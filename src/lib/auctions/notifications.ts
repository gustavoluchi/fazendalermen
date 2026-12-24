import { sql } from '@payloadcms/db-postgres'
import type { Payload, PayloadRequest } from 'payload'

import { email as farmEmail } from '@/lib/farmContact'
import { ORDER_STATUS_LABELS, type OrderStatusValue } from '@/lib/orderStatus'
import type { Order } from '@/payload-types'
import { getServerSideURL } from '@/utilities/getURL'
import { getPayloadPgPool } from './notify'
import { transactionSession } from './transaction'

export type AuctionNotificationKind =
  | 'outbid'
  | 'won_buyer'
  | 'won_farm'
  | 'approval_requested'
  | 'approval_decision'
  | 'order_created_farm'
  | 'order_created_buyer'
  | 'order_status_changed'

export type EnqueueAuctionNotificationInput = {
  dedupeKey: string
  kind: AuctionNotificationKind
  recipient: string
  subject: string
  body: string
  auction?: number | null
  order?: number | null
  buyer?: number | null
  maxAttempts?: number
  nextAttemptAt?: Date
}

export type ProcessNotificationsResult = {
  claimed: number
  sent: number
  retried: number
  failed: number
}

const DEFAULT_MAX_ATTEMPTS = 5
const DEFAULT_RETRY_BASE_MS = 30_000
const MAX_RETRY_DELAY_MS = 30 * 60_000
const DEFAULT_STALE_PROCESSING_MS = 5 * 60_000
const MAX_ERROR_LENGTH = 2_000

const brlFormatter = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

function formatAmount(cents?: number | null): string {
  if (typeof cents !== 'number' || !Number.isFinite(cents)) return 'Sob consulta'
  return brlFormatter.format(cents / 100)
}

function getStatusLabel(status?: string | null): string {
  if (!status) return 'Atualizado'
  return ORDER_STATUS_LABELS[status as OrderStatusValue] ?? status
}

function truncateError(error: unknown): string {
  const message =
    error instanceof Error ? error.stack || error.message : typeof error === 'string' ? error : String(error)
  return message.slice(0, MAX_ERROR_LENGTH)
}

export function extractNumericId(
  value: number | string | { id?: number | string | null } | null | undefined,
): number | null {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value > 0 ? value : null
  }
  if (typeof value === 'string') {
    const parsed = Number(value)
    return Number.isSafeInteger(parsed) && parsed > 0 && String(parsed) === value.trim()
      ? parsed
      : null
  }
  if (value && typeof value === 'object' && 'id' in value) {
    return extractNumericId(value.id)
  }
  return null
}

export function buildOutbidNotification(params: {
  auctionId: number
  bidId: number
  recipientEmail: string
  recipientName?: string | null
  buyerId: number
  productTitle?: string | null
  productSlug?: string | null
  newAmount: number
}): EnqueueAuctionNotificationInput {
  const baseUrl = getServerSideURL().replace(/\/+$/, '')
  const lotUrl = params.productSlug
    ? `${baseUrl}/produtos/${params.productSlug}`
    : `${baseUrl}/loja?auction=true`

  return {
    dedupeKey: `outbid:${params.auctionId}:${params.bidId}`,
    kind: 'outbid',
    recipient: params.recipientEmail,
    subject: 'Seu lance foi superado — Fazenda Lermen',
    body: [
      `Olá, ${params.recipientName?.trim() || 'comprador'}!`,
      `Outro comprador cobriu o seu lance${params.productTitle ? ` em "${params.productTitle}"` : ''}.`,
      `Novo maior lance: ${formatAmount(params.newAmount)}.`,
      `Acompanhe o leilão e envie um novo lance em: ${lotUrl}`,
    ].join('\n\n'),
    auction: params.auctionId,
    buyer: params.buyerId,
  }
}

export function buildWinningOrderFarmNotification(
  auctionId: number,
  order: Partial<Order> & { id: number },
): EnqueueAuctionNotificationInput {
  const totalText = formatAmount(order.amount)
  const buyerName = order.buyerName?.trim() || 'Cliente'

  return {
    dedupeKey: `won-farm:${auctionId}:${order.id}`,
    kind: 'won_farm',
    recipient: farmEmail,
    subject: `Leilão encerrado — Pedido #${order.id}`,
    body: [
      'Novo pedido pendente de aprovação registrado no site.',
      `Pedido: #${order.id}`,
      `Comprador: ${buyerName}`,
      order.customerEmail ? `E-mail: ${order.customerEmail}` : null,
      order.buyerPhone ? `Celular: ${order.buyerPhone}` : null,
      `Total: ${totalText}`,
    ]
      .filter(Boolean)
      .join('\n'),
    auction: auctionId,
    order: order.id,
    buyer:
      typeof order.customer === 'object' && order.customer !== null
        ? order.customer.id
        : typeof order.customer === 'number'
          ? order.customer
          : null,
  }
}

export function buildWinningOrderBuyerNotification(
  auctionId: number,
  order: Partial<Order> & { id: number },
): EnqueueAuctionNotificationInput | null {
  if (!order.customerEmail) return null

  const totalText = formatAmount(order.amount)
  const buyerName = order.buyerName?.trim() || 'Cliente'
  const baseUrl = getServerSideURL().replace(/\/+$/, '')

  return {
    dedupeKey: `won-buyer:${auctionId}:${order.id}`,
    kind: 'won_buyer',
    recipient: order.customerEmail,
    subject: `Você venceu o leilão — Pedido #${order.id}`,
    body: [
      `Olá, ${buyerName}!`,
      `Você venceu o leilão da Fazenda Lermen. Consulte o Pedido #${order.id} para combinar os próximos passos.\n${baseUrl}/pedidos/${order.id}`,
      `Total do pedido: ${totalText} (frete por conta do comprador).`,
      `Status atual: ${getStatusLabel(order.status)}.`,
      'Em breve entraremos em contato para confirmar a disponibilidade e combinar os próximos passos.',
    ].join('\n\n'),
    auction: auctionId,
    order: order.id,
    buyer:
      typeof order.customer === 'object' && order.customer !== null
        ? order.customer.id
        : typeof order.customer === 'number'
          ? order.customer
          : null,
  }
}

export function buildApprovalRequestedFarmNotification(params: {
  approvalId: number
  buyerId: number
  buyerName?: string | null
  buyerEmail: string
  buyerPhone?: string | null
}): EnqueueAuctionNotificationInput {
  const adminURL = `${getServerSideURL().replace(/\/+$/, '')}/admin/collections/auction-approvals/${params.approvalId}`
  return {
    dedupeKey: `approval-requested:${params.approvalId}`,
    kind: 'approval_requested',
    recipient: farmEmail,
    subject: 'Nova solicitação de habilitação para leilão — Fazenda Lermen',
    body: [
      'Um comprador solicitou habilitação para dar lances nos leilões online.',
      `Comprador: ${params.buyerName?.trim() || params.buyerEmail}`,
      `E-mail: ${params.buyerEmail}`,
      `WhatsApp: ${params.buyerPhone ?? 'não informado'}`,
      `Revisar no painel: ${adminURL}`,
    ].join('\n'),
    buyer: params.buyerId,
  }
}

export function buildApprovalDecisionBuyerNotification(params: {
  approvalId: number
  buyerId: number
  buyerEmail: string
  status: 'approved' | 'declined' | 'revoked'
  updatedAt?: string | number
}): EnqueueAuctionNotificationInput {
  const statusLabel = { approved: 'aprovada', declined: 'recusada', revoked: 'revogada' }[
    params.status
  ]
  const stamp = params.updatedAt ?? Date.now()
  return {
    dedupeKey: `approval-decision:${params.approvalId}:${params.status}:${stamp}`,
    kind: 'approval_decision',
    recipient: params.buyerEmail,
    subject: 'Habilitação para leilões — Fazenda Lermen',
    body: `Sua habilitação para dar lances foi ${statusLabel}. Acompanhe a situação em Minha conta na Fazenda Lermen.`,
    buyer: params.buyerId,
  }
}

export function buildOrderCreatedFarmNotification(
  order: Partial<Order> & { id: number | string },
): EnqueueAuctionNotificationInput {
  const totalText = formatAmount(order.amount)
  const buyerName = order.buyerName?.trim() || 'Cliente'

  return {
    dedupeKey: `order-created-farm:${order.id}`,
    kind: 'order_created_farm',
    recipient: farmEmail,
    subject: `Novo pedido #${order.id} — Fazenda Lermen`,
    body: [
      'Novo pedido pendente de aprovação registrado no site.',
      `Pedido: #${order.id}`,
      `Comprador: ${buyerName}`,
      order.customerEmail ? `E-mail: ${order.customerEmail}` : null,
      order.buyerPhone ? `Celular: ${order.buyerPhone}` : null,
      `Total: ${totalText}`,
    ]
      .filter(Boolean)
      .join('\n'),
    order: extractNumericId(order.id),
    buyer: extractNumericId(order.customer),
  }
}

export function buildOrderCreatedBuyerNotification(
  order: Partial<Order> & { id: number | string },
): EnqueueAuctionNotificationInput | null {
  if (!order.customerEmail) return null

  const totalText = formatAmount(order.amount)
  const buyerName = order.buyerName?.trim() || 'Cliente'

  return {
    dedupeKey: `order-created-buyer:${order.id}`,
    kind: 'order_created_buyer',
    recipient: order.customerEmail,
    subject: `Pedido #${order.id} registrado — Fazenda Lermen`,
    body: [
      `Olá, ${buyerName}!`,
      `Recebemos sua solicitação de compra na Fazenda Lermen (Pedido #${order.id}).`,
      `Total do pedido: ${totalText} (frete por conta do comprador).`,
      `Status atual: ${getStatusLabel(order.status)}.`,
      'Em breve entraremos em contato para confirmar a disponibilidade e combinar os próximos passos.',
    ].join('\n\n'),
    order: extractNumericId(order.id),
    buyer: extractNumericId(order.customer),
  }
}

export function buildOrderStatusChangedNotification(
  order: Partial<Order> & { id: number | string },
  previousStatus?: string | null,
): EnqueueAuctionNotificationInput | null {
  if (!order.customerEmail) return null

  const newLabel = getStatusLabel(order.status)
  const prevLabel = getStatusLabel(previousStatus)
  const buyerName = order.buyerName?.trim() || 'Cliente'
  const stamp = order.updatedAt ?? Date.now()

  return {
    dedupeKey: `order-status:${order.id}:${previousStatus ?? 'none'}->${order.status ?? 'unknown'}:${stamp}`,
    kind: 'order_status_changed',
    recipient: order.customerEmail,
    subject: `Atualização do pedido #${order.id}: ${newLabel} — Fazenda Lermen`,
    body: [
      `Olá, ${buyerName}!`,
      `O status do seu pedido #${order.id} na Fazenda Lermen foi atualizado.`,
      `De: ${prevLabel}`,
      `Para: ${newLabel}`,
      'Em caso de dúvidas, responda este e-mail ou fale conosco pelo WhatsApp.',
    ].join('\n\n'),
    order: extractNumericId(order.id),
    buyer: extractNumericId(order.customer),
  }
}

/**
 * Atomically inserts a notification row using ON CONFLICT DO NOTHING so duplicate
 * keys inside an open Postgres transaction never abort the transaction.
 */
export async function enqueueAuctionNotification(
  payload: Payload,
  input: EnqueueAuctionNotificationInput,
  req?: Pick<PayloadRequest, 'transactionID'>,
): Promise<number | null> {
  const maxAttempts = input.maxAttempts ?? DEFAULT_MAX_ATTEMPTS
  const nextAttemptAt = (input.nextAttemptAt ?? new Date()).toISOString()
  const auctionId = input.auction ?? null
  const orderId = input.order ?? null
  const buyerId = input.buyer ?? null

  if (req?.transactionID != null) {
    const db = await transactionSession(payload, req.transactionID)
    const { rows } = await db.execute(sql`
      INSERT INTO auction_notifications (
        dedupe_key,
        kind,
        status,
        recipient,
        subject,
        body,
        auction_id,
        order_id,
        buyer_id,
        attempts,
        max_attempts,
        next_attempt_at,
        updated_at,
        created_at
      )
      VALUES (
        ${input.dedupeKey},
        ${input.kind}::enum_auction_notifications_kind,
        'pending'::enum_auction_notifications_status,
        ${input.recipient},
        ${input.subject},
        ${input.body},
        ${auctionId},
        ${orderId},
        ${buyerId},
        0,
        ${maxAttempts},
        ${nextAttemptAt},
        clock_timestamp(),
        clock_timestamp()
      )
      ON CONFLICT (dedupe_key) DO NOTHING
      RETURNING id
    `)
    return rows[0]?.id != null ? Number(rows[0].id) : null
  }

  const pool = getPayloadPgPool(payload)
  if (pool) {
    const result = (await pool.query(
      `
        INSERT INTO auction_notifications (
          dedupe_key,
          kind,
          status,
          recipient,
          subject,
          body,
          auction_id,
          order_id,
          buyer_id,
          attempts,
          max_attempts,
          next_attempt_at,
          updated_at,
          created_at
        )
        VALUES (
          $1,
          $2::enum_auction_notifications_kind,
          'pending'::enum_auction_notifications_status,
          $3,
          $4,
          $5,
          $6,
          $7,
          $8,
          0,
          $9,
          $10,
          clock_timestamp(),
          clock_timestamp()
        )
        ON CONFLICT (dedupe_key) DO NOTHING
        RETURNING id
      `,
      [
        input.dedupeKey,
        input.kind,
        input.recipient,
        input.subject,
        input.body,
        auctionId,
        orderId,
        buyerId,
        maxAttempts,
        nextAttemptAt,
      ],
    )) as { rows?: Array<{ id?: number | string }> }
    return result.rows?.[0]?.id != null ? Number(result.rows[0].id) : null
  }

  const created = await payload.create({
    collection: 'auction-notifications',
    overrideAccess: true,
    context: { auctionNotificationWorker: true },
    data: {
      dedupeKey: input.dedupeKey,
      kind: input.kind,
      status: 'pending',
      recipient: input.recipient,
      subject: input.subject,
      body: input.body,
      auction: auctionId ?? undefined,
      order: orderId ?? undefined,
      buyer: buyerId ?? undefined,
      attempts: 0,
      maxAttempts,
      nextAttemptAt,
    },
  })
  return created.id
}

type ClaimedNotificationRow = {
  id: number | string
  kind: AuctionNotificationKind
  recipient: string
  subject: string
  body: string
  auction_id: number | string | null
  order_id: number | string | null
  buyer_id: number | string | null
  attempts: number | string
  max_attempts: number | string
}

export async function processPendingAuctionNotifications(
  payload: Payload,
  options?: {
    limit?: number
    auctionId?: number
    orderId?: number
    ids?: number[]
    retryBaseMs?: number
    staleProcessingMs?: number
  },
): Promise<ProcessNotificationsResult> {
  if (process.env.DISABLE_ORDER_EMAILS === 'true') {
    return { claimed: 0, sent: 0, retried: 0, failed: 0 }
  }
  if (typeof payload?.sendEmail !== 'function') {
    return { claimed: 0, sent: 0, retried: 0, failed: 0 }
  }

  const pool = getPayloadPgPool(payload)
  if (!pool) {
    return { claimed: 0, sent: 0, retried: 0, failed: 0 }
  }

  const limit = Math.max(1, Math.min(100, options?.limit ?? 25))
  const retryBaseMs = Math.max(100, options?.retryBaseMs ?? DEFAULT_RETRY_BASE_MS)
  const staleProcessingSecs = Math.max(
    1,
    Math.ceil((options?.staleProcessingMs ?? DEFAULT_STALE_PROCESSING_MS) / 1000),
  )

  const conditions: string[] = [
    `((status = 'pending' AND next_attempt_at <= clock_timestamp()) OR (status = 'processing' AND updated_at <= clock_timestamp() - make_interval(secs => $1)))`,
  ]
  const params: unknown[] = [staleProcessingSecs]

  if (options?.auctionId !== undefined) {
    params.push(options.auctionId)
    conditions.push(`auction_id = $${params.length}`)
  }

  if (options?.orderId !== undefined) {
    params.push(options.orderId)
    conditions.push(`order_id = $${params.length}`)
  }

  if (options?.ids !== undefined) {
    if (options.ids.length === 0) {
      return { claimed: 0, sent: 0, retried: 0, failed: 0 }
    }
    params.push(options.ids)
    conditions.push(`id = ANY($${params.length}::int[])`)
  }

  params.push(limit)
  const limitParam = `$${params.length}`

  const claimedResult = (await pool.query(
    `
      WITH due AS (
        SELECT id
        FROM auction_notifications
        WHERE ${conditions.join(' AND ')}
        ORDER BY next_attempt_at ASC, id ASC
        LIMIT ${limitParam}
        FOR UPDATE SKIP LOCKED
      )
      UPDATE auction_notifications n
      SET status = 'processing'::enum_auction_notifications_status,
          updated_at = clock_timestamp()
      FROM due
      WHERE n.id = due.id
      RETURNING
        n.id,
        n.kind,
        n.recipient,
        n.subject,
        n.body,
        n.auction_id,
        n.order_id,
        n.buyer_id,
        n.attempts,
        n.max_attempts
    `,
    params,
  )) as { rows?: ClaimedNotificationRow[] }

  const rows = claimedResult.rows ?? []
  let sent = 0
  let retried = 0
  let failed = 0

  for (const row of rows) {
    const notificationId = Number(row.id)
    const auctionId = row.auction_id != null ? Number(row.auction_id) : null
    const orderId = row.order_id != null ? Number(row.order_id) : null
    const nextAttempts = Number(row.attempts) + 1
    const maxAttempts = Math.max(1, Number(row.max_attempts) || DEFAULT_MAX_ATTEMPTS)

    try {
      await payload.sendEmail({
        to: row.recipient,
        subject: row.subject,
        text: row.body,
      })

      await pool.query(
        `
          UPDATE auction_notifications
          SET status = 'sent'::enum_auction_notifications_status,
              attempts = $2,
              sent_at = clock_timestamp(),
              last_error = NULL,
              updated_at = clock_timestamp()
          WHERE id = $1
        `,
        [notificationId, nextAttempts],
      )
      sent += 1
    } catch (error) {
      const lastError = truncateError(error)
      if (nextAttempts >= maxAttempts) {
        await pool.query(
          `
            UPDATE auction_notifications
            SET status = 'failed'::enum_auction_notifications_status,
                attempts = $2,
                last_error = $3,
                updated_at = clock_timestamp()
            WHERE id = $1
          `,
          [notificationId, nextAttempts, lastError],
        )
        failed += 1
        payload.logger?.error?.(
          {
            event: 'auction.notification_failed_permanently',
            notificationId,
            kind: row.kind,
            auctionId,
            orderId,
            attempts: nextAttempts,
            err: error,
          },
          'Auction notification reached max attempts and requires admin attention',
        )
      } else {
        const delayMs = Math.min(retryBaseMs * 4 ** (nextAttempts - 1), MAX_RETRY_DELAY_MS)
        await pool.query(
          `
            UPDATE auction_notifications
            SET status = 'pending'::enum_auction_notifications_status,
                attempts = $2,
                next_attempt_at = clock_timestamp() + make_interval(secs => $3),
                last_error = $4,
                updated_at = clock_timestamp()
            WHERE id = $1
          `,
          [notificationId, nextAttempts, delayMs / 1000, lastError],
        )
        retried += 1
        payload.logger?.warn?.(
          {
            event: 'auction.notification_retry_scheduled',
            notificationId,
            kind: row.kind,
            auctionId,
            orderId,
            attempts: nextAttempts,
            retryInSeconds: Math.round(delayMs / 1000),
            err: error,
          },
          'Auction notification failed; retry scheduled',
        )
      }
    }
  }

  return { claimed: rows.length, sent, retried, failed }
}

export async function drainAuctionNotifications(
  payload: Payload,
  options?: {
    batchSize?: number
    maxBatches?: number
    auctionId?: number
    orderId?: number
    retryBaseMs?: number
  },
): Promise<ProcessNotificationsResult> {
  const batchSize = options?.batchSize ?? 25
  const maxBatches = options?.maxBatches ?? 10
  const totals: ProcessNotificationsResult = { claimed: 0, sent: 0, retried: 0, failed: 0 }

  for (let i = 0; i < maxBatches; i += 1) {
    const batch = await processPendingAuctionNotifications(payload, {
      limit: batchSize,
      auctionId: options?.auctionId,
      orderId: options?.orderId,
      retryBaseMs: options?.retryBaseMs,
    })
    totals.claimed += batch.claimed
    totals.sent += batch.sent
    totals.retried += batch.retried
    totals.failed += batch.failed
    if (batch.claimed < batchSize) break
  }

  return totals
}

export async function requeueFailedAuctionNotifications(
  payload: Payload,
  options?: { ids?: number[] },
): Promise<number> {
  const pool = getPayloadPgPool(payload)
  if (!pool) return 0

  if (options?.ids !== undefined) {
    if (options.ids.length === 0) return 0
    const result = (await pool.query(
      `
        UPDATE auction_notifications
        SET status = 'pending'::enum_auction_notifications_status,
            attempts = 0,
            next_attempt_at = clock_timestamp(),
            last_error = NULL,
            sent_at = NULL,
            updated_at = clock_timestamp()
        WHERE status = 'failed' AND id = ANY($1::int[])
        RETURNING id
      `,
      [options.ids],
    )) as { rows?: Array<{ id: number }> }
    return result.rows?.length ?? 0
  }

  const result = (await pool.query(
    `
      UPDATE auction_notifications
      SET status = 'pending'::enum_auction_notifications_status,
          attempts = 0,
          next_attempt_at = clock_timestamp(),
          last_error = NULL,
          sent_at = NULL,
          updated_at = clock_timestamp()
      WHERE status = 'failed'
      RETURNING id
    `,
  )) as { rows?: Array<{ id: number }> }
  return result.rows?.length ?? 0
}
