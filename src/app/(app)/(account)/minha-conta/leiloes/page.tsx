import { clsx } from 'clsx'
import configPromise from '@payload-config'
import type { Metadata } from 'next'
import { headers as getHeaders } from 'next/headers'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getPayload } from 'payload'
import { Button } from '@/components/ui/button'
import { type AuctionPhase, buyerAuctionActivity } from '@/lib/auctions/service'
import { whatsappUrl } from '@/lib/farmContact'

export const metadata: Metadata = {
  title: 'Meus leilões',
}

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const date = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
})

const APPROVAL_LABELS: Record<
  Awaited<ReturnType<typeof buyerAuctionActivity>>['approvalStatus'],
  { title: string; description: string; tone: string }
> = {
  unverified: {
    title: 'Verificação de e-mail pendente',
    description: 'Confirme seu e-mail antes de solicitar habilitação para dar lances.',
    tone: 'text-amber-700',
  },
  unrequested: {
    title: 'Não solicitada',
    description: 'Solicite sua habilitação para participar dos leilões online da Fazenda Lermen.',
    tone: 'text-muted-foreground',
  },
  pending: {
    title: 'Em análise',
    description: 'Sua solicitação foi recebida e está sendo analisada pela equipe da fazenda.',
    tone: 'text-amber-700',
  },
  approved: {
    title: 'Habilitada para dar lances',
    description: 'Sua conta está aprovada para participar dos leilões online.',
    tone: 'text-emerald-700',
  },
  declined: {
    title: 'Solicitação recusada',
    description: 'Entre em contato com a Fazenda pelo WhatsApp para mais informações.',
    tone: 'text-destructive',
  },
  revoked: {
    title: 'Habilitação revogada',
    description: 'Entre em contato com a Fazenda pelo WhatsApp para revisar sua habilitação.',
    tone: 'text-destructive',
  },
}

const PHASE_LABELS: Record<AuctionPhase, string> = {
  upcoming: 'Aguardando abertura',
  open: 'Leilão aberto',
  settling: 'Calculando resultado',
  sold: 'Encerrado',
  noBids: 'Encerrado sem lances',
  cancelled: 'Cancelado',
}

export default async function MyAuctionsPage() {
  const payload = await getPayload({ config: configPromise })
  const { user } = await payload.auth({ headers: await getHeaders() })

  if (!user) {
    redirect('/entrar?redirect=/minha-conta/leiloes')
  }

  const activity = await buyerAuctionActivity(payload, user)
  const approval = APPROVAL_LABELS[activity.approvalStatus]

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-medium">Meus leilões</h1>
        <p className="text-muted-foreground text-sm">
          Acompanhe o status da sua habilitação e os leilões nos quais você já enviou lances.
        </p>
      </div>

      <section className="bg-card space-y-3 rounded-xl border p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-medium">Habilitação para leilões</h2>
          <span className={clsx('font-medium', approval.tone)}>{approval.title}</span>
        </div>
        <p className="text-muted-foreground text-sm">{approval.description}</p>
        <div className="flex flex-wrap gap-3 pt-1">
          {activity.approvalStatus === 'unrequested' || activity.approvalStatus === 'unverified' ? (
            <Button asChild size="sm">
              <Link href="/habilitacao-leilao">Solicitar habilitação</Link>
            </Button>
          ) : null}
          {activity.approvalStatus === 'declined' || activity.approvalStatus === 'revoked' ? (
            <Button asChild size="sm" variant="outline">
              <a href={whatsappUrl} rel="noopener noreferrer" target="_blank">
                Falar com a Fazenda no WhatsApp
              </a>
            </Button>
          ) : null}
          <Button asChild size="sm" variant="outline">
            <Link href="/loja?auction=true">Ver leilões na loja</Link>
          </Button>
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-xl font-medium">Leilões com seus lances</h2>
        {activity.items.length === 0 ? (
          <div className="border-border space-y-3 rounded-xl border p-6">
            <p className="text-muted-foreground text-sm">
              Você ainda não enviou lances em nenhum leilão online.
            </p>
            <Button asChild size="sm" variant="outline">
              <Link href="/loja?auction=true">Explorar lotes em leilão</Link>
            </Button>
          </div>
        ) : (
          <ul className="space-y-4">
            {activity.items.map((item) => {
              const isOpen = item.phase === 'open' || item.phase === 'settling'
              const isWon = item.phase === 'sold' && item.leading
              const statusLabel = isWon
                ? item.orderCancelled
                  ? 'Pedido cancelado'
                  : 'Você venceu este leilão'
                : isOpen
                  ? item.leading
                    ? 'Você está na frente'
                    : 'Seu lance foi superado'
                  : item.phase === 'sold'
                    ? 'Arrematado por outro comprador'
                    : PHASE_LABELS[item.phase]

              const statusClass =
                (isOpen || isWon) && item.leading && !item.orderCancelled
                  ? 'text-emerald-700'
                  : isOpen && !item.leading
                    ? 'text-amber-700'
                    : 'text-muted-foreground'

              return (
                <li
                  key={item.auctionId}
                  className="bg-card flex flex-col gap-4 rounded-xl border p-5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {item.productSlug ? (
                        <Link
                          className="text-lg font-medium hover:underline"
                          href={`/produtos/${item.productSlug}`}
                        >
                          {item.productTitle}
                        </Link>
                      ) : (
                        <span className="text-lg font-medium">{item.productTitle}</span>
                      )}
                      <span className="bg-muted text-muted-foreground rounded-full px-2.5 py-0.5 font-mono text-[11px] uppercase">
                        {PHASE_LABELS[item.phase]}
                      </span>
                    </div>
                    <p className={clsx('text-sm font-medium', statusClass)}>{statusLabel}</p>
                    <p className="text-muted-foreground text-sm">
                      Seu maior lance: <strong>{currency.format(item.userHighestBid / 100)}</strong>
                      {item.currentAmount !== null ? (
                        <>
                          {' '}
                          · Maior lance atual:{' '}
                          <strong>{currency.format(item.currentAmount / 100)}</strong>
                        </>
                      ) : null}
                    </p>
                    <p className="text-muted-foreground text-xs">
                      Encerramento: {date.format(new Date(item.endsAt))} (horário de Brasília)
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {item.productSlug ? (
                      <Button asChild size="sm" variant="outline">
                        <Link href={`/produtos/${item.productSlug}`}>Ver lote</Link>
                      </Button>
                    ) : null}
                    {item.orderId ? (
                      <Button asChild size="sm">
                        <Link href={`/pedidos/${item.orderId}`}>Ver pedido #{item.orderId}</Link>
                      </Button>
                    ) : null}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
