'use client'

import Link from 'next/link'
import { type FormEvent, useCallback, useEffect, useId, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { getGAClientId, trackPlaceBid } from '@/lib/analytics'
import { formatAuctionCountdown, parseBRLInput } from '@/lib/auctions/format'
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

class PollError extends Error {
  retryAfterMs?: number

  constructor(message: string, retryAfterMs?: number) {
    super(message)
    this.retryAfterMs = retryAfterMs
  }
}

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
  const minBidHintId = useId()
  const errorId = useId()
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
  const [extendedNotice, setExtendedNotice] = useState('')
  const inFlight = useRef(false)
  const confirmationRef = useRef<HTMLElement | null>(null)
  const amountInputRef = useRef<HTMLInputElement | null>(null)
  const snapshotRef = useRef<AuctionSnapshot | undefined>(initialSnapshot)
  const previousEndsAtRef = useRef<{ id: number; endsAt: string } | null>(
    initialSnapshot ? { id: initialSnapshot.id, endsAt: initialSnapshot.endsAt } : null,
  )
  const serverOffset = useRef(initialSnapshot ? initialSnapshot.now - Date.now() : 0)
  const lastZeroRefreshKey = useRef('')
  const terminalFetched = useRef(false)

  const refresh = useCallback(
    async (signal?: AbortSignal): Promise<AuctionSnapshot> => {
      const response = await fetch(`/api/auction-status/${product}`, { cache: 'no-store', signal })
      if (!response.ok) {
        const retryAfter = Number(response.headers.get('retry-after'))
        const retryAfterMs =
          Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : undefined
        throw new PollError('Não foi possível atualizar o leilão.', retryAfterMs)
      }
      const updated: AuctionSnapshot = await response.json()
      if (!snapshotRef.current || updated.now >= snapshotRef.current.now) {
        snapshotRef.current = updated
        serverOffset.current = updated.now - Date.now()
        setSnapshot(updated)
      }
      terminalFetched.current = isTerminal(updated.phase)
      setPollError('')
      return updated
    },
    [product],
  )

  const phase = snapshot?.phase
  const startsAt = snapshot?.startsAt
  const endsAt = snapshot?.endsAt
  const hasSnapshot = snapshot !== undefined

  useEffect(() => {
    const controller = new AbortController()
    let polling = false
    let pendingRefresh = false
    let sseConnected = false
    let hadSseConnection = false
    let source: EventSource | null = null
    let timerId: number | undefined
    let consecutiveErrors = 0
    terminalFetched.current = false

    function closeStream() {
      if (source) {
        source.close()
        source = null
      }
      sseConnected = false
    }

    function computeDelay(snap?: AuctionSnapshot): number | null {
      if (isTerminal(snap?.phase)) return null
      if (sseConnected) return 60_000
      if (snap?.phase === 'upcoming' && snap.startsAt) {
        const msUntilStart = Date.parse(snap.startsAt) - (Date.now() + serverOffset.current)
        return msUntilStart > 10 * 60_000 ? 60_000 : 15_000
      }
      return 5_000
    }

    function scheduleNext(overrideDelayMs?: number) {
      window.clearTimeout(timerId)
      if (controller.signal.aborted || document.visibilityState !== 'visible') return
      if (isTerminal(snapshotRef.current?.phase) && terminalFetched.current) return
      const delay = overrideDelayMs ?? computeDelay(snapshotRef.current)
      if (delay === null) return
      timerId = window.setTimeout(() => {
        void runPoll()
      }, delay)
    }

    async function runPoll() {
      if (controller.signal.aborted || document.visibilityState !== 'visible') return
      if (isTerminal(snapshotRef.current?.phase) && terminalFetched.current) return
      if (polling) {
        pendingRefresh = true
        return
      }
      polling = true
      try {
        const updated = await refresh(controller.signal)
        if (!controller.signal.aborted) {
          consecutiveErrors = 0
          if (isTerminal(updated.phase)) {
            closeStream()
          } else {
            scheduleNext()
          }
        }
      } catch (err) {
        if (controller.signal.aborted) return
        consecutiveErrors += 1
        setPollError('Não foi possível atualizar o leilão. Tente novamente em instantes.')
        const retryAfterMs = err instanceof PollError ? err.retryAfterMs : undefined
        const backoffMs = Math.min(5_000 * 2 ** (consecutiveErrors - 1), 30_000)
        scheduleNext(retryAfterMs ? Math.max(retryAfterMs, 5_000) : backoffMs)
      } finally {
        polling = false
        if (pendingRefresh && !controller.signal.aborted) {
          pendingRefresh = false
          void runPoll()
        }
      }
    }

    function openStream() {
      if (
        typeof EventSource === 'undefined' ||
        source ||
        controller.signal.aborted ||
        (isTerminal(snapshotRef.current?.phase) && terminalFetched.current) ||
        isTerminal(snapshotRef.current?.phase)
      ) {
        return
      }
      const nextSource = new EventSource(`/api/auction-stream/${product}`)
      source = nextSource

      nextSource.addEventListener('open', () => {
        if (controller.signal.aborted || source !== nextSource) return
        sseConnected = true
        if (hadSseConnection) {
          void runPoll()
        } else {
          hadSseConnection = true
          scheduleNext()
        }
      })

      nextSource.addEventListener('error', () => {
        if (controller.signal.aborted || source !== nextSource) return
        sseConnected = false
        scheduleNext()
      })

      nextSource.addEventListener('update', (event) => {
        if (controller.signal.aborted || source !== nextSource) return
        let data: { snapshot?: AuctionSnapshot } | null = null
        try {
          data = JSON.parse((event as MessageEvent).data) as { snapshot?: AuctionSnapshot }
        } catch {
          void runPoll()
          return
        }
        const prev = snapshotRef.current
        if (prev && prev.approval !== 'approved' && !prev.ownBid && data?.snapshot) {
          const incoming = data.snapshot
          if (incoming.now >= prev.now) {
            const merged: AuctionSnapshot = {
              ...incoming,
              approval: prev.approval,
              leading: false,
              ownBid: false,
              order: null,
            }
            snapshotRef.current = merged
            serverOffset.current = incoming.now - Date.now()
            setSnapshot(merged)
            setPollError('')
          }
          if (isTerminal(incoming.phase)) {
            terminalFetched.current = true
            closeStream()
            window.clearTimeout(timerId)
          } else {
            scheduleNext()
          }
        } else {
          void runPoll()
        }
      })

      nextSource.addEventListener('approval', () => {
        if (controller.signal.aborted || source !== nextSource) return
        void runPoll()
      })

      nextSource.addEventListener('resync', () => {
        if (controller.signal.aborted || source !== nextSource) return
        void runPoll()
      })
    }

    function handleVisibilityChange() {
      window.clearTimeout(timerId)
      if (document.visibilityState === 'visible') {
        openStream()
        void runPoll()
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    if (document.visibilityState === 'visible') {
      openStream()
      void runPoll()
    }

    return () => {
      closeStream()
      controller.abort()
      window.clearTimeout(timerId)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [refresh, product])

  useEffect(() => {
    const targetIso = phase === 'upcoming' ? startsAt : endsAt
    if (!targetIso || !hasSnapshot || isTerminal(phase)) {
      setSeconds(0)
      return
    }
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
  }, [phase, startsAt, endsAt, hasSnapshot, refresh])

  const hasConfirmation = confirmation !== undefined
  useEffect(() => {
    if (hasConfirmation) {
      confirmationRef.current?.focus()
    }
  }, [hasConfirmation])

  const snapshotId = snapshot?.id
  useEffect(() => {
    if (!snapshotId || !endsAt) return
    const prev = previousEndsAtRef.current
    if (prev && prev.id === snapshotId) {
      if (phase === 'open' && Date.parse(endsAt) > Date.parse(prev.endsAt)) {
        setExtendedNotice('Prazo estendido em 2 minutos por lance nos instantes finais.')
      } else if (isTerminal(phase)) {
        setExtendedNotice('')
      }
    } else {
      setExtendedNotice('')
    }
    previousEndsAtRef.current = { id: snapshotId, endsAt }
  }, [snapshotId, endsAt, phase])

  function cancelConfirmation() {
    setConfirmation(undefined)
    window.requestAnimationFrame(() => {
      amountInputRef.current?.focus()
    })
  }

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
  const countdown = formatAuctionCountdown(seconds)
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
          <p role="status" aria-live="polite" aria-atomic="true" className="font-medium">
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
                      Abre em{' '}
                      <span role="timer" aria-live="off">
                        {countdown}
                      </span>
                    </p>
                  )}
                </>
              )}
              <p>Encerramento em {date.format(new Date(snapshot.endsAt))} (horário de Brasília)</p>
              {snapshot.phase === 'open' && (
                <p>
                  Tempo restante:{' '}
                  <span role="timer" aria-live="off">
                    {countdown}
                  </span>
                </p>
              )}
              <p>Um lance nos últimos 2 minutos reinicia a contagem em 2 minutos.</p>
              {extendedNotice && snapshot.phase === 'open' ? (
                <p role="status" aria-live="polite" className="mt-1 font-medium text-amber-700">
                  {extendedNotice}
                </p>
              ) : null}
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
                <p role="status" aria-live="polite" aria-atomic="true" className="font-medium">
                  {snapshot.leading ? 'Seu lance está na frente.' : 'Seu lance foi superado.'}
                </p>
              )}
              {!snapshot.leading && (
                <>
                  <p id={minBidHintId}>
                    Próximo lance mínimo <strong>{currency.format(snapshot.minimum / 100)}</strong>
                  </p>
                  {confirmation ? (
                    <section
                      ref={confirmationRef}
                      aria-label="Confirmação de lance"
                      tabIndex={-1}
                      className="focus-visible:ring-ring space-y-2 rounded-md outline-none focus-visible:ring-2"
                      onKeyDown={(event) => {
                        if (event.key === 'Escape' && !busy) {
                          event.preventDefault()
                          cancelConfirmation()
                        }
                      }}
                    >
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
                        onClick={cancelConfirmation}
                      >
                        Voltar
                      </Button>
                    </section>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={seconds === 0}
                          onClick={() => prepareAmount(snapshot.minimum)}
                        >
                          Lance mínimo ({currency.format(snapshot.minimum / 100)})
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          disabled={seconds === 0}
                          onClick={() => prepareAmount(snapshot.minimum + snapshot.increment)}
                        >
                          +1× ({currency.format((snapshot.minimum + snapshot.increment) / 100)})
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          disabled={seconds === 0}
                          onClick={() => prepareAmount(snapshot.minimum + snapshot.increment * 2)}
                        >
                          +2× ({currency.format((snapshot.minimum + snapshot.increment * 2) / 100)})
                        </Button>
                      </div>
                      <form onSubmit={prepare} className="space-y-2">
                        <label className="block text-sm" htmlFor={amountId}>
                          Seu lance em reais
                        </label>
                        <input
                          ref={amountInputRef}
                          className="bg-background max-w-full rounded-md border px-3 py-2"
                          id={amountId}
                          name="amount"
                          inputMode="decimal"
                          aria-describedby={error ? `${minBidHintId} ${errorId}` : minBidHintId}
                          aria-invalid={Boolean(bidError)}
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
      {Boolean(error) && (
        <p id={errorId} role="alert" aria-live="assertive">
          {error}
        </p>
      )}
    </section>
  )
}
