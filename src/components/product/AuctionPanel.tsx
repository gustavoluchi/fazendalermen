'use client'

import Link from 'next/link'
import { type FormEvent, useCallback, useEffect, useId, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { getGAClientId, trackPlaceBid } from '@/lib/analytics'
import { parseBRLInput } from '@/lib/auctions/format'
import type { AuctionSnapshot } from '@/lib/auctions/service'
import { whatsappLink } from '@/lib/farmContact'

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const date = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
})
const labels = {
  upcoming: 'Aguardando abertura',
  open: 'Leilão aberto',
  settling: 'Calculando o resultado',
  sold: 'Leilão encerrado',
  noBids: 'Encerrado sem lances',
  cancelled: 'Leilão cancelado',
}

const isTerminal = (phase?: AuctionSnapshot['phase']) =>
  phase === 'sold' || phase === 'noBids' || phase === 'cancelled'

export function AuctionPanel({
  product,
  productTitle,
  slug,
  initialSnapshot,
}: {
  product: number
  productTitle?: string
  slug: string
  initialSnapshot?: AuctionSnapshot
}) {
  const titleId = useId()
  const amountId = useId()
  const [snapshot, setSnapshot] = useState<AuctionSnapshot | undefined>(initialSnapshot)
  const [seconds, setSeconds] = useState(0)
  const [pollError, setPollError] = useState('')
  const [bidError, setBidError] = useState('')
  const [confirmation, setConfirmation] = useState<{
    auction: number
    amount: number
    nonce: string
  }>()
  const [busy, setBusy] = useState(false)
  const inFlight = useRef(false)
  const serverOffset = useRef(initialSnapshot ? initialSnapshot.now - Date.now() : 0)
  const lastZeroRefreshKey = useRef('')
  const terminalFetched = useRef(false)

  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      const response = await fetch(`/api/auction-status/${product}`, { cache: 'no-store', signal })
      if (!response.ok) throw new Error('Não foi possível atualizar o leilão.')
      const updated: AuctionSnapshot = await response.json()
      setSnapshot((previous) => (!previous || updated.now >= previous.now ? updated : previous))
      setPollError('')
    },
    [product],
  )

  const phase = snapshot?.phase
  const startsAt = snapshot?.startsAt
  const endsAt = snapshot?.endsAt
  const serverNow = snapshot?.now

  useEffect(() => {
    const controller = new AbortController()
    function update() {
      if (document.visibilityState === 'visible') {
        void refresh(controller.signal).catch(() => {
          if (!controller.signal.aborted) {
            setPollError('Não foi possível atualizar o leilão. Tente novamente em instantes.')
          }
        })
      }
    }

    if (isTerminal(phase)) {
      if (!terminalFetched.current && document.visibilityState === 'visible') {
        void refresh(controller.signal)
          .then(() => {
            if (!controller.signal.aborted) terminalFetched.current = true
          })
          .catch(() => {
            if (!controller.signal.aborted) {
              setPollError('Não foi possível atualizar o leilão. Tente novamente em instantes.')
            }
          })
      }
      return () => controller.abort()
    }
    terminalFetched.current = false
    update()

    let delay = 5000
    if (phase === 'upcoming' && startsAt && serverNow !== undefined) {
      const msUntilStart = Date.parse(startsAt) - serverNow
      delay = msUntilStart > 10 * 60_000 ? 60_000 : 15_000
    }

    const interval = window.setInterval(update, delay)
    document.addEventListener('visibilitychange', update)
    return () => {
      controller.abort()
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', update)
    }
  }, [refresh, phase, startsAt, serverNow])

  useEffect(() => {
    const targetIso = phase === 'upcoming' ? startsAt : endsAt
    if (!targetIso || serverNow === undefined || isTerminal(phase)) {
      setSeconds(0)
      return
    }
    serverOffset.current = serverNow - Date.now()
    const key = `${phase}:${targetIso}`

    function tick() {
      const remaining = Math.max(
        0,
        Math.ceil((Date.parse(targetIso ?? '') - Date.now() - serverOffset.current) / 1000),
      )
      setSeconds(remaining)
      if (remaining === 0 && lastZeroRefreshKey.current !== key) {
        lastZeroRefreshKey.current = key
        void refresh().catch(() => undefined)
      }
    }
    tick()
    const interval = window.setInterval(tick, 1000)
    return () => window.clearInterval(interval)
  }, [phase, startsAt, endsAt, serverNow, refresh])

  function prepareAmount(amount: number | null) {
    if (!snapshot || amount === null) {
      setBidError('Informe o valor em reais, por exemplo 1.200,50.')
      return
    }
    if (amount < snapshot.minimum || amount > 1_000_000_000) {
      setBidError('Confira o lance mínimo exibido e informe um valor válido.')
      return
    }
    setBidError('')
    setConfirmation({ auction: snapshot.id, amount, nonce: crypto.randomUUID() })
  }

  function prepare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const raw = String(new FormData(event.currentTarget).get('amount') ?? '')
    prepareAmount(parseBRLInput(raw))
  }

  async function bid() {
    if (!confirmation || !snapshot || inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setBidError('')
    try {
      const response = await fetch('/api/auction-action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'bid',
          ...confirmation,
          gaClientId: getGAClientId(),
        }),
      })
      if (!response.ok) {
        const data = await response.json()
        if (response.status < 500) setConfirmation(undefined)
        setBidError(data.error ?? 'Não foi possível enviar o lance.')
      } else {
        trackPlaceBid({
          auctionId: confirmation.auction,
          productId: product,
          productTitle,
          amountInCentavos: confirmation.amount,
        })
        setConfirmation(undefined)
      }
      await refresh()
    } catch {
      setBidError('Não foi possível confirmar a atualização. Se necessário, tente novamente.')
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }

  const approvalURL = `/habilitacao-leilao?lote=${encodeURIComponent(slug)}`
  const canApply = snapshot?.phase === 'upcoming' || snapshot?.phase === 'open'
  const countdown = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((part) => String(part).padStart(2, '0'))
    .join(':')
  const confirmationOutdated = Boolean(
    confirmation && snapshot && snapshot.minimum > confirmation.amount,
  )
  const highJumpWarning = Boolean(
    confirmation &&
      snapshot &&
      !confirmationOutdated &&
      confirmation.amount >= snapshot.minimum * 5,
  )
  const error = bidError || pollError

  return (
    <section className="bg-card space-y-4 rounded-xl border p-5" aria-labelledby={titleId}>
      <h2 id={titleId} className="text-xl font-semibold">
        Leilão online
      </h2>
      {snapshot ? (
        <>
          <p role="status" className="font-medium">
            {labels[snapshot.phase]}
          </p>
          {Boolean(snapshot.cancelReason) && <p>{snapshot.cancelReason}</p>}
          {snapshot.phase !== 'cancelled' && (
            <div className="space-y-1">
              <p>
                {snapshot.amount !== null ? 'Maior lance' : 'Lance inicial'}{' '}
                <strong>{currency.format((snapshot.amount ?? snapshot.openingBid) / 100)}</strong>
              </p>
              <p className="text-muted-foreground text-sm">
                Incremento mínimo: {currency.format(snapshot.increment / 100)}
                {snapshot.bidCount > 0
                  ? ` · ${snapshot.bidCount} ${snapshot.bidCount === 1 ? 'lance' : 'lances'}`
                  : ''}
              </p>
            </div>
          )}
          {Boolean(canApply) && (
            <div className="text-sm">
              {snapshot.phase === 'upcoming' && (
                <>
                  <p>Início em {date.format(new Date(snapshot.startsAt))}</p>
                  {seconds > 0 && (
                    <p>
                      Abre em <span role="timer">{countdown}</span>
                    </p>
                  )}
                </>
              )}
              <p>Encerramento em {date.format(new Date(snapshot.endsAt))} (horário de Brasília)</p>
              {snapshot.phase === 'open' && (
                <p>
                  Tempo restante <span role="timer">{countdown}</span>
                </p>
              )}
              <p>Um lance nos últimos 2 minutos reinicia a contagem em 2 minutos.</p>
            </div>
          )}
          {canApply && snapshot.approval === 'pending' && (
            <p>Solicitação de habilitação em análise.</p>
          )}
          {canApply && (snapshot.approval === 'declined' || snapshot.approval === 'revoked') && (
            <div className="space-y-2">
              <p role="status">
                {snapshot.approval === 'declined'
                  ? 'Sua solicitação de habilitação foi recusada.'
                  : 'Sua habilitação para leilões foi revogada.'}
              </p>
              <Button asChild variant="outline">
                <a
                  href={whatsappLink(
                    'Olá! Gostaria de falar sobre minha habilitação para dar lances no leilão.',
                  )}
                  rel="noopener noreferrer"
                  target="_blank"
                >
                  Falar com a Fazenda no WhatsApp
                </a>
              </Button>
            </div>
          )}
          {canApply &&
            !['pending', 'approved', 'declined', 'revoked'].includes(snapshot.approval) && (
              <Button asChild>
                <Link href={approvalURL}>Solicitar aprovação para dar lances</Link>
              </Button>
            )}
          {snapshot.phase === 'open' && snapshot.approval === 'approved' && (
            <div className="space-y-3">
              {Boolean(snapshot.ownBid) && (
                <p role="status" className="font-medium">
                  {snapshot.leading ? 'Seu lance está na frente.' : 'Seu lance foi superado.'}
                </p>
              )}
              {!snapshot.leading && (
                <>
                  <p>
                    Próximo lance mínimo <strong>{currency.format(snapshot.minimum / 100)}</strong>
                  </p>
                  {confirmation ? (
                    <div className="space-y-2">
                      <p>Confirme seu lance de {currency.format(confirmation.amount / 100)}.</p>
                      {confirmationOutdated && (
                        <p role="alert" className="text-sm font-medium text-amber-700">
                          O lance mínimo subiu para {currency.format(snapshot.minimum / 100)}. Volte
                          e informe um novo valor.
                        </p>
                      )}
                      {highJumpWarning && (
                        <p role="alert" className="text-sm font-medium text-amber-700">
                          Atenção: este valor está muito acima do lance mínimo (
                          {currency.format(snapshot.minimum / 100)}). Confira antes de confirmar.
                        </p>
                      )}
                      <Button
                        type="button"
                        disabled={busy || seconds === 0 || confirmationOutdated}
                        onClick={bid}
                      >
                        Confirmar lance
                      </Button>{' '}
                      <Button
                        type="button"
                        disabled={busy}
                        variant="outline"
                        onClick={() => setConfirmation(undefined)}
                      >
                        Voltar
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={seconds === 0}
                        onClick={() => prepareAmount(snapshot.minimum)}
                      >
                        Dar lance mínimo ({currency.format(snapshot.minimum / 100)})
                      </Button>
                      <form onSubmit={prepare} className="space-y-2">
                        <label className="block text-sm" htmlFor={amountId}>
                          Seu lance em reais
                        </label>
                        <input
                          className="bg-background max-w-full rounded-md border px-3 py-2"
                          id={amountId}
                          name="amount"
                          inputMode="decimal"
                          placeholder={String(snapshot.minimum / 100).replace('.', ',')}
                          required
                        />{' '}
                        <Button type="submit" disabled={seconds === 0}>
                          Revisar lance
                        </Button>
                      </form>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
          {snapshot.recentBids.length > 0 && snapshot.phase !== 'cancelled' && (
            <div className="border-t pt-3">
              <h3 className="text-muted-foreground mb-2 font-mono text-xs uppercase">
                Últimos lances
              </h3>
              <ul className="space-y-1 text-sm">
                {snapshot.recentBids.map((entry, index) => (
                  <li
                    key={`${entry.createdAt}-${entry.amount}`}
                    className="flex items-center justify-between gap-2"
                  >
                    <span>
                      {currency.format(entry.amount / 100)}
                      {entry.isOwn ? ' (seu lance)' : index === 0 ? ' (maior lance)' : ''}
                    </span>
                    <span className="text-muted-foreground text-xs">
                      {date.format(new Date(entry.createdAt))}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {snapshot.phase === 'sold' && snapshot.orderCancelled && (
            <p role="status" className="text-sm">
              Leilão encerrado (pedido cancelado). Fale com a Fazenda pelo WhatsApp para saber sobre
              nova disponibilidade.
            </p>
          )}
          {snapshot.order !== null && !snapshot.orderCancelled && (
            <div className="space-y-2">
              <p>Você venceu o leilão. Combine o pagamento e a retirada com a Fazenda.</p>
              <Button asChild>
                <Link href={`/pedidos/${snapshot.order}`}>Ver pedido</Link>
              </Button>{' '}
              <Button asChild variant="outline">
                <a
                  href={whatsappLink(
                    `Olá! Venci o leilão e gostaria de combinar o pedido #${snapshot.order}.`,
                  )}
                >
                  Falar no WhatsApp
                </a>
              </Button>
            </div>
          )}
        </>
      ) : (
        <p>Carregando leilão…</p>
      )}
      {Boolean(error) && <p role="alert">{error}</p>}
    </section>
  )
}
