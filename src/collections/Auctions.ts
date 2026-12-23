import { sql } from '@payloadcms/db-postgres'
import { APIError, type CollectionConfig } from 'payload'

import { adminOnly } from '@/access/adminOnly'
import { notifyAuctionEvent } from '@/lib/auctions/notify'
import {
  databaseTime,
  lockAuction,
  relatedID,
  syncLatestProductVersion,
  transactionSession,
} from '@/lib/auctions/transaction'
import { email as farmEmail } from '@/lib/farmContact'
import { getServerSideURL } from '@/utilities/getURL'

const money = (value: unknown) =>
  typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 1_000_000_000

export const Auctions: CollectionConfig = {
  slug: 'auctions',
  labels: { singular: 'Leilão', plural: 'Leilões' },
  admin: {
    group: 'Loja',
    useAsTitle: 'label',
    defaultColumns: ['label', 'startsAt', 'endsAt', 'status'],
    description: 'Crie um leilão para um animal ou lote publicado com uma unidade em estoque.',
  },
  access: { read: adminOnly, create: adminOnly, update: adminOnly, delete: () => false },
  indexes: [{ fields: ['status', 'endsAt'] }],
  fields: [
    {
      name: 'label',
      label: 'Identificação',
      type: 'text',
      admin: { readOnly: true },
    },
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
      admin: {
        date: { pickerAppearance: 'dayAndTime' },
      },
    },
    {
      name: 'endsAt',
      label: 'Encerramento',
      type: 'date',
      required: true,
      index: true,
      admin: {
        date: { pickerAppearance: 'dayAndTime' },
      },
    },
    {
      name: 'openingBid',
      label: 'Lance inicial (centavos)',
      type: 'number',
      required: true,
      min: 1,
      admin: {
        description: 'Em centavos. Ex.: 150000 = R$ 1.500,00.',
      },
    },
    {
      name: 'increment',
      label: 'Incremento mínimo (centavos)',
      type: 'number',
      required: true,
      min: 1,
      admin: {
        description: 'Em centavos. Ex.: 5000 = R$ 50,00.',
      },
    },
    {
      name: 'cancelReason',
      label: 'Motivo público do cancelamento',
      type: 'text',
      maxLength: 240,
      admin: {
        description: 'Preencha para cancelar o leilão ao salvar.',
        condition: (data, _, { operation }) =>
          operation !== 'create' && (data?.status === 'scheduled' || Boolean(data?.cancelReason)),
      },
    },
    {
      name: 'status',
      label: 'Resultado',
      type: 'select',
      defaultValue: 'scheduled',
      required: true,
      admin: {
        readOnly: true,
        condition: (_, __, { operation }) => operation !== 'create',
      },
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
      admin: {
        readOnly: true,
        condition: (data, _, { operation }) => operation !== 'create' && Boolean(data?.order),
      },
    },
  ],
  hooks: {
    beforeChange: [
      async ({ req, operation, data, originalDoc, context }) => {
        if (context.auctionSettlement) return data

        let nowMs: number
        if (operation === 'update') {
          const { now } = await lockAuction(req.payload, req, originalDoc.id)
          nowMs = now.getTime()
          const current = await req.payload.findByID({
            collection: 'auctions',
            id: originalDoc.id,
            depth: 0,
            req,
          })
          if (current.status !== 'scheduled' || nowMs >= Date.parse(current.endsAt)) {
            throw new APIError('O leilão já foi encerrado.', 409)
          }
          data.product = current.product
          data.order = current.order
          data.label = current.label ?? data.label
          if (data.cancelReason?.trim()) {
            return {
              label: current.label,
              product: current.product,
              startsAt: current.startsAt,
              endsAt: current.endsAt,
              openingBid: current.openingBid,
              increment: current.increment,
              cancelReason: data.cancelReason.trim(),
              status: 'cancelled',
            }
          }
          if (nowMs >= Date.parse(current.startsAt)) {
            throw new APIError('Após a abertura, somente o cancelamento é permitido.', 409)
          }
        } else {
          const productId = relatedID(data.product)
          const db = await transactionSession(req.payload, req.transactionID)
          const { rows } =
            await db.execute(sql`SELECT id, title FROM products WHERE id = ${productId}
          AND _status = 'published' AND inventory = 1 AND COALESCE(availability, 'available') = 'available'
          AND COALESCE(enable_variants, false) = false AND herd_group_id IS NULL FOR UPDATE`)
          if (!rows.length)
            throw new APIError(
              'Escolha um item publicado, disponível, com estoque de 1, sem variantes ou rebanho compartilhado.',
              409,
            )
          const { rows: timeRows } = await db.execute(sql`SELECT clock_timestamp() AS now`)
          nowMs = databaseTime(timeRows[0].now).getTime()
          const active = await req.payload.find({
            collection: 'auctions',
            where: { product: { equals: productId }, status: { equals: 'scheduled' } },
            limit: 1,
            depth: 0,
            req,
          })
          if (active.docs.length)
            throw new APIError('Este item já tem um leilão aguardando encerramento.', 409)
          await db.execute(sql`UPDATE products SET auction_only = true WHERE id = ${productId}`)
          await syncLatestProductVersion(db, productId, { auctionOnly: true })
          data.product = productId
          data.label = `${String(rows[0].title ?? 'Lote')} (#${productId})`
          data.order = null
        }
        const starts = Date.parse(data.startsAt ?? originalDoc?.startsAt)
        const ends = Date.parse(data.endsAt ?? originalDoc?.endsAt)
        if (
          !Number.isFinite(starts) ||
          !Number.isFinite(ends) ||
          ends <= starts ||
          ends <= nowMs ||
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
    afterChange: [
      async ({ doc, req, context }) => {
        if (context.auctionSettlement || !doc.product) return
        await notifyAuctionEvent(
          req.payload,
          {
            type: 'auction',
            productId: relatedID(doc.product),
            auctionId: doc.id,
          },
          req,
        )
      },
    ],
  },
}

export const AuctionApprovals: CollectionConfig = {
  slug: 'auction-approvals',
  labels: { singular: 'Habilitação para leilão', plural: 'Habilitações para leilão' },
  admin: {
    group: 'Loja',
    useAsTitle: 'label',
    defaultColumns: ['label', 'buyer', 'phone', 'status', 'createdAt'],
  },
  access: { read: adminOnly, create: () => false, update: adminOnly, delete: () => false },
  fields: [
    {
      name: 'label',
      label: 'Identificação',
      type: 'text',
      admin: { readOnly: true },
    },
    {
      name: 'buyer',
      label: 'Comprador',
      type: 'relationship',
      relationTo: 'users',
      unique: true,
      required: true,
      admin: { readOnly: true },
    },
    {
      name: 'phone',
      label: 'WhatsApp',
      type: 'text',
      virtual: 'buyer.phone',
      admin: { readOnly: true },
    },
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
      async ({ operation, data, originalDoc, req }) => {
        if (operation === 'update') {
          return {
            ...data,
            label: originalDoc.label ?? data.label,
            buyer: originalDoc.buyer,
          }
        }
        const buyerId = relatedID(data.buyer)
        const buyer = await req.payload.findByID({
          collection: 'users',
          id: buyerId,
          depth: 0,
          req,
          disableErrors: true,
        })
        const displayName = buyer?.name?.trim() || buyer?.email || `Usuário #${buyerId}`
        return {
          ...data,
          buyer: buyerId,
          label: buyer?.phone ? `${displayName} — ${buyer.phone}` : displayName,
        }
      },
    ],
    afterChange: [
      async ({ doc, previousDoc, operation, req }) => {
        if (operation === 'create' || doc.status !== previousDoc?.status) {
          await notifyAuctionEvent(
            req.payload,
            {
              type: 'approval',
              buyerId: relatedID(doc.buyer),
            },
            req,
          )
        }
        if (process.env.DISABLE_ORDER_EMAILS === 'true') return

        if (operation === 'create') {
          try {
            const buyer = await req.payload.findByID({
              collection: 'users',
              id: relatedID(doc.buyer),
              depth: 0,
              req,
            })
            const adminURL = `${getServerSideURL().replace(/\/+$/, '')}/admin/collections/auction-approvals/${doc.id}`
            await req.payload.sendEmail({
              to: farmEmail,
              subject: 'Nova solicitação de habilitação para leilão — Fazenda Lermen',
              text: [
                'Um comprador solicitou habilitação para dar lances nos leilões online.',
                `Comprador: ${buyer.name?.trim() || buyer.email}`,
                `E-mail: ${buyer.email}`,
                `WhatsApp: ${buyer.phone ?? 'não informado'}`,
                `Revisar no painel: ${adminURL}`,
              ].join('\n'),
            })
          } catch (error) {
            req.payload.logger.warn({
              event: 'auction.approval_farm_email_failed',
              approvalId: doc.id,
              err: error,
            })
          }
          return
        }

        if (
          operation !== 'update' ||
          doc.status === previousDoc?.status ||
          doc.status === 'pending'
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
  indexes: [
    { fields: ['auction', 'amount'], unique: true },
    { fields: ['auction', 'buyer'] },
  ],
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
    { name: 'gaClientId', type: 'text', hidden: true },
  ],
}
