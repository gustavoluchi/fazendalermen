'use client'

import Link from 'next/link'
import { type FormEvent, useCallback, useEffect, useId, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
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

export function AuctionPanel({ product, slug }: { product: number; slug: string }) {
  const titleId = useId()
  const amountId = useId()
  const [snapshot, setSnapshot] = useState<AuctionSnapshot>()
  const [seconds, setSeconds] = useState(0)
  const [error, setError] = useState('')
  const [confirmation, setConfirmation] = useState<{
    auction: number
    amount: number
    nonce: string
  }>()
  const [busy, setBusy] = useState(false)
  const inFlight = useRef(false)
  const serverOffset = useRef(0)

  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      const response = await fetch(`/api/auction-status/${product}`, { cache: 'no-store', signal })
      if (!response.ok) throw new Error('Não foi possível atualizar o leilão.')
      const updated: AuctionSnapshot = await response.json()
      setSnapshot((previous) => (!previous || updated.now >= previous.now ? updated : previous))
    },
    [product],
  )

  useEffect(() => {
    const controller = new AbortController()
    function update() {
      if (document.visibilityState === 'visible') {
        void refresh(controller.signal).catch(() => {
          if (!controller.signal.aborted)
            setError('Não foi possível atualizar o leilão. Tente novamente em instantes.')
        })
      }
    }
    update()
    const interval = window.setInterval(update, 5000)
    document.addEventListener('visibilitychange', update)
    return () => {
      controller.abort()
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', update)
    }
  }, [refresh])

  const endsAt = snapshot?.endsAt
  const serverNow = snapshot?.now
  useEffect(() => {
    if (!endsAt || serverNow === undefined) return
    serverOffset.current = serverNow - Date.now()
    function tick() {
      setSeconds(
        Math.max(
          0,
          Math.ceil((Date.parse(endsAt ?? '') - Date.now() - serverOffset.current) / 1000),
        ),
      )
    }
    tick()
    const interval = window.setInterval(tick, 1000)
    return () => window.clearInterval(interval)
  }, [endsAt, serverNow])

  function prepare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const raw = String(new FormData(event.currentTarget).get('amount') ?? '').trim()
    if (!/^\d{1,8}([,.]\d{1,2})?$/.test(raw)) {
      setError('Informe o valor em reais, por exemplo 1200,50.')
      return
    }
    const amount = Math.round(Number(raw.replace(',', '.')) * 100)
    if (!snapshot || amount < snapshot.minimum || amount > 1_000_000_000) {
      setError('Confira o lance mínimo exibido e informe um valor válido.')
      return
    }
    setError('')
    setConfirmation({ auction: snapshot.id, amount, nonce: crypto.randomUUID() })
  }

  async function bid() {
    if (!confirmation || !snapshot || inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/auction-action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'bid', ...confirmation }),
      })
      if (!response.ok) {
        const data = await response.json()
        if (response.status < 500) setConfirmation(undefined)
        setError(data.error ?? 'Não foi possível enviar o lance.')
      } else {
        setConfirmation(undefined)
      }
      await refresh()
    } catch {
      setError('Não foi possível confirmar a atualização. Se necessário, tente novamente.')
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
            <p>
              {snapshot.amount !== null ? 'Maior lance' : 'Lance inicial'}{' '}
              <strong>{currency.format((snapshot.amount ?? snapshot.openingBid) / 100)}</strong>
            </p>
          )}
          {Boolean(canApply) && (
            <div className="text-sm">
              {snapshot.phase === 'upcoming' && (
                <p>Início em {date.format(new Date(snapshot.startsAt))}</p>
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
          {canApply && !['pending', 'approved'].includes(snapshot.approval) && (
            <Button asChild>
              <Link href={approvalURL}>Solicitar aprovação para dar lances</Link>
            </Button>
          )}
          {snapshot.phase === 'open' && snapshot.approval === 'approved' && (
            <div className="space-y-3">
              <p>
                Próximo lance mínimo <strong>{currency.format(snapshot.minimum / 100)}</strong>
              </p>
              {Boolean(snapshot.ownBid) && (
                <p role="status">
                  {snapshot.leading ? 'Seu lance está na frente.' : 'Seu lance foi superado.'}
                </p>
              )}
              {confirmation ? (
                <div className="space-y-2">
                  <p>Confirme seu lance de {currency.format(confirmation.amount / 100)}.</p>
                  <Button type="button" disabled={busy} onClick={bid}>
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
                <form onSubmit={prepare} className="space-y-2">
                  <label className="block text-sm" htmlFor={amountId}>
                    Seu lance em reais
                  </label>
                  <input
                    className="bg-background max-w-full rounded-md border px-3 py-2"
                    id={amountId}
                    name="amount"
                    inputMode="decimal"
                    required
                  />{' '}
                  <Button type="submit" disabled={seconds === 0}>
                    Revisar lance
                  </Button>
                </form>
              )}
            </div>
          )}
          {snapshot.order !== null && (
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
