import { sql } from '@payloadcms/db-postgres'
import { APIError, type CollectionConfig } from 'payload'

import { adminOnly } from '@/access/adminOnly'
import { lockAuction, transactionSession } from '@/lib/auctions/transaction'

const money = (value: unknown) =>
  typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 1_000_000_000

export const Auctions: CollectionConfig = {
  slug: 'auctions',
  labels: { singular: 'Leilão', plural: 'Leilões' },
  admin: {
    group: 'Loja',
    useAsTitle: 'product',
    defaultColumns: ['product', 'startsAt', 'endsAt', 'status'],
    description: 'Crie um leilão para um animal ou lote publicado com uma unidade em estoque.',
  },
  access: { read: adminOnly, create: adminOnly, update: adminOnly, delete: () => false },
  fields: [
    {
      name: 'product',
      label: 'Animal ou lote',
      type: 'relationship',
      relationTo: 'products',
      required: true,
      index: true,
      admin: { condition: (_, __, { operation }) => operation === 'create' },
    },
    {
      name: 'startsAt',
      label: 'Início',
      type: 'date',
      required: true,
      admin: { date: { pickerAppearance: 'dayAndTime' } },
    },
    {
      name: 'endsAt',
      label: 'Encerramento',
      type: 'date',
      required: true,
      index: true,
      admin: { date: { pickerAppearance: 'dayAndTime' } },
    },
    { name: 'openingBid', label: 'Lance inicial (centavos)', type: 'number', required: true },
    { name: 'increment', label: 'Incremento mínimo (centavos)', type: 'number', required: true },
    {
      name: 'cancelReason',
      label: 'Motivo público do cancelamento',
      type: 'text',
      maxLength: 240,
      admin: { description: 'Preencha para cancelar o leilão ao salvar.' },
    },
    {
      name: 'status',
      label: 'Resultado',
      type: 'select',
      defaultValue: 'scheduled',
      required: true,
      admin: { readOnly: true },
      options: [
        { value: 'scheduled', label: 'Agendado ou aberto' },
        { value: 'sold', label: 'Arrematado' },
        { value: 'noBids', label: 'Encerrado sem lances' },
        { value: 'cancelled', label: 'Cancelado' },
      ],
    },
    {
      name: 'order',
      label: 'Pedido do vencedor',
      type: 'relationship',
      relationTo: 'orders',
      admin: { readOnly: true },
    },
  ],
  hooks: {
    beforeChange: [
      async ({ req, operation, data, originalDoc, context }) => {
        if (context.auctionSettlement) return data

        if (operation === 'update') {
          const { now } = await lockAuction(req.payload, req, originalDoc.id)
          const current = await req.payload.findByID({
            collection: 'auctions',
            id: originalDoc.id,
            depth: 0,
            req,
          })
          if (current.status !== 'scheduled' || now.getTime() >= Date.parse(current.endsAt)) {
            throw new APIError('O leilão já foi encerrado.', 409)
          }
          data.product = current.product
          data.order = current.order
          if (data.cancelReason?.trim()) {
            return {
              product: current.product,
              startsAt: current.startsAt,
              endsAt: current.endsAt,
              openingBid: current.openingBid,
              increment: current.increment,
              cancelReason: data.cancelReason.trim(),
              status: 'cancelled',
            }
          }
          if (now.getTime() >= Date.parse(current.startsAt)) {
            throw new APIError('Após a abertura, somente o cancelamento é permitido.', 409)
          }
        } else {
          const db = await transactionSession(req.payload, req.transactionID)
          const { rows } = await db.execute(sql`SELECT id FROM products WHERE id = ${data.product}
          AND _status = 'published' AND inventory = 1 AND COALESCE(availability, 'available') = 'available'
          AND COALESCE(enable_variants, false) = false AND herd_group_id IS NULL FOR UPDATE`)
          if (!rows.length)
            throw new APIError(
              'Escolha um item publicado, disponível, com estoque de 1, sem variantes ou rebanho compartilhado.',
              409,
            )
          const active = await req.payload.find({
            collection: 'auctions',
            where: { product: { equals: data.product }, status: { equals: 'scheduled' } },
            limit: 1,
            depth: 0,
            req,
          })
          if (active.docs.length)
            throw new APIError('Este item já tem um leilão aguardando encerramento.', 409)
          await db.execute(sql`UPDATE products SET auction_only = true WHERE id = ${data.product}`)
          data.order = null
        }
        const starts = Date.parse(data.startsAt ?? originalDoc?.startsAt)
        const ends = Date.parse(data.endsAt ?? originalDoc?.endsAt)
        if (
          !Number.isFinite(starts) ||
          !Number.isFinite(ends) ||
          ends <= starts ||
          ends <= Date.now() ||
          !money(data.openingBid ?? originalDoc?.openingBid) ||
          !money(data.increment ?? originalDoc?.increment)
        ) {
          throw new APIError('Confira as datas, o lance inicial e o incremento em centavos.', 400)
        }
        data.status = 'scheduled'
        data.cancelReason = null
        return data
      },
    ],
  },
}

export const AuctionApprovals: CollectionConfig = {
  slug: 'auction-approvals',
  labels: { singular: 'Habilitação para leilão', plural: 'Habilitações para leilão' },
  admin: {
    group: 'Loja',
    useAsTitle: 'buyer',
    defaultColumns: ['buyer', 'phone', 'status', 'createdAt'],
  },
  access: { read: adminOnly, create: () => false, update: adminOnly, delete: () => false },
  fields: [
    {
      name: 'buyer',
      label: 'Comprador',
      type: 'relationship',
      relationTo: 'users',
      unique: true,
      required: true,
      admin: { readOnly: true },
    },
    { name: 'phone', label: 'WhatsApp', type: 'text', required: true, admin: { readOnly: true } },
    {
      name: 'status',
      label: 'Situação',
      type: 'select',
      defaultValue: 'pending',
      required: true,
      options: [
        { value: 'pending', label: 'Em análise' },
        { value: 'approved', label: 'Aprovada' },
        { value: 'declined', label: 'Recusada' },
        { value: 'revoked', label: 'Revogada' },
      ],
    },
  ],
  hooks: {
    beforeChange: [
      ({ operation, data, originalDoc }) =>
        operation === 'update'
          ? { ...data, buyer: originalDoc.buyer, phone: originalDoc.phone }
          : data,
    ],
    afterChange: [
      async ({ doc, previousDoc, operation, req }) => {
        if (
          operation !== 'update' ||
          doc.status === previousDoc?.status ||
          doc.status === 'pending' ||
          process.env.DISABLE_ORDER_EMAILS === 'true'
        )
          return
        try {
          const buyer = await req.payload.findByID({
            collection: 'users',
            id: typeof doc.buyer === 'object' ? doc.buyer.id : doc.buyer,
            req,
          })
          const status = { approved: 'aprovada', declined: 'recusada', revoked: 'revogada' }[
            doc.status as 'approved' | 'declined' | 'revoked'
          ]
          await req.payload.sendEmail({
            to: buyer.email,
            subject: 'Habilitação para leilões — Fazenda Lermen',
            text: `Sua habilitação para dar lances foi ${status}. Acompanhe a situação em Minha conta na Fazenda Lermen.`,
          })
        } catch (error) {
          req.payload.logger.warn({
            event: 'auction.approval_email_failed',
            approvalId: doc.id,
            err: error,
          })
        }
      },
    ],
  },
}

export const AuctionBids: CollectionConfig = {
  slug: 'auction-bids',
  labels: { singular: 'Lance', plural: 'Lances' },
  admin: { group: 'Loja', defaultColumns: ['auction', 'amount', 'buyer', 'createdAt'] },
  access: { read: adminOnly, create: () => false, update: () => false, delete: () => false },
  fields: [
    {
      name: 'auction',
      label: 'Leilão',
      type: 'relationship',
      relationTo: 'auctions',
      required: true,
      index: true,
    },
    {
      name: 'buyer',
      label: 'Comprador',
      type: 'relationship',
      relationTo: 'users',
      required: true,
    },
    { name: 'amount', label: 'Valor (centavos)', type: 'number', required: true },
    { name: 'requestKey', type: 'text', required: true, unique: true, hidden: true },
  ],
}
