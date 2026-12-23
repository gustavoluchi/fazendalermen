import config from '@payload-config'
import { getPayload } from 'payload'
import type React from 'react'

import { normalizeBuyerPhone } from '@/lib/buyerPhone'

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

function buildBuyerWhatsAppLink(phone: string | null | undefined, message: string): string | null {
  if (!phone) return null
  const normalized = normalizeBuyerPhone(phone)
  if (!normalized) return null
  const digits = normalized.replace(/\D/g, '')
  return `https://wa.me/55${digits}?text=${encodeURIComponent(message)}`
}

export async function OperationalInbox(): Promise<React.JSX.Element | null> {
  try {
    const payload = await getPayload({ config })
    const now = new Date()
    const nowIso = now.toISOString()
    const plus24hIso = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString()

    const [pendingOrders, pendingApprovals, expiringReservations] = await Promise.all([
      payload.find({
        collection: 'orders',
        where: { status: { equals: 'pending' } },
        sort: '-createdAt',
        limit: 5,
        depth: 0,
        select: {
          buyerName: true,
          buyerPhone: true,
          amount: true,
          createdAt: true,
        },
        overrideAccess: true,
      }),
      payload.find({
        collection: 'auction-approvals',
        where: { status: { equals: 'pending' } },
        sort: '-createdAt',
        limit: 5,
        depth: 1,
        overrideAccess: true,
      }),
      payload.count({
        collection: 'orders',
        where: {
          status: {
            in: ['pending', 'processing', 'awaiting_payment', 'partial_payment', 'reserved'],
          },
          reservationExpiresAt: {
            greater_than_equal: nowIso,
            less_than_equal: plus24hIso,
          },
        },
        overrideAccess: true,
      }),
    ])

    return (
      <section className="before-dashboard__inbox" aria-label="Caixa de entrada operacional">
        <h5 className="before-dashboard__analytics-title">Caixa de entrada operacional</h5>
        <div className="before-dashboard__kpis">
          <a
            className="before-dashboard__kpi before-dashboard__kpi--link"
            href="/admin/collections/orders?where%5Bstatus%5D%5Bequals%5D=pending"
          >
            <span className="before-dashboard__kpi-label">Pedidos pendentes</span>
            <span className="before-dashboard__kpi-value">{pendingOrders.totalDocs}</span>
          </a>
          <a
            className="before-dashboard__kpi before-dashboard__kpi--link"
            href="/admin/collections/auction-approvals?where%5Bstatus%5D%5Bequals%5D=pending"
          >
            <span className="before-dashboard__kpi-label">Habilitações pendentes</span>
            <span className="before-dashboard__kpi-value">{pendingApprovals.totalDocs}</span>
          </a>
          <a
            className="before-dashboard__kpi before-dashboard__kpi--link"
            href="/admin/collections/orders"
          >
            <span className="before-dashboard__kpi-label">Reservas expirando (24h)</span>
            <span className="before-dashboard__kpi-value">{expiringReservations.totalDocs}</span>
          </a>
        </div>

        {pendingOrders.docs.length > 0 ? (
          <div className="before-dashboard__inbox-group">
            <strong className="before-dashboard__inbox-heading">Últimos pedidos pendentes</strong>
            <ul>
              {pendingOrders.docs.map((order) => {
                const name = order.buyerName || `Pedido #${order.id}`
                const amountLabel =
                  typeof order.amount === 'number' ? currency.format(order.amount / 100) : null
                const waUrl = buildBuyerWhatsAppLink(
                  order.buyerPhone,
                  `Olá${order.buyerName ? `, ${order.buyerName}` : ''}! Aqui é da Fazenda Lermen sobre o pedido #${order.id}.`,
                )
                return (
                  <li key={order.id}>
                    <a href={`/admin/collections/orders/${order.id}`}>
                      #{order.id} — {name}
                      {amountLabel ? ` (${amountLabel})` : ''}
                    </a>
                    {waUrl ? (
                      <a
                        className="before-dashboard__inbox-wa"
                        href={waUrl}
                        rel="noopener noreferrer"
                        target="_blank"
                      >
                        WhatsApp
                      </a>
                    ) : null}
                  </li>
                )
              })}
            </ul>
          </div>
        ) : null}

        {pendingApprovals.docs.length > 0 ? (
          <div className="before-dashboard__inbox-group">
            <strong className="before-dashboard__inbox-heading">
              Habilitações de leilão pendentes
            </strong>
            <ul>
              {pendingApprovals.docs.map((approval) => {
                const buyer =
                  approval.buyer && typeof approval.buyer === 'object' ? approval.buyer : null
                const name = buyer?.name || buyer?.email || `Habilitação #${approval.id}`
                const waUrl = buildBuyerWhatsAppLink(
                  buyer?.phone,
                  `Olá${buyer?.name ? `, ${buyer.name}` : ''}! Aqui é da Fazenda Lermen sobre sua solicitação de habilitação para leilões.`,
                )
                return (
                  <li key={approval.id}>
                    <a href={`/admin/collections/auction-approvals/${approval.id}`}>{name}</a>
                    {waUrl ? (
                      <a
                        className="before-dashboard__inbox-wa"
                        href={waUrl}
                        rel="noopener noreferrer"
                        target="_blank"
                      >
                        WhatsApp
                      </a>
                    ) : null}
                  </li>
                )
              })}
            </ul>
          </div>
        ) : null}
      </section>
    )
  } catch {
    return null
  }
}
