'use client'

import { useRouter } from 'next/navigation'
import { type FormEvent, useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { trackAuctionApprovalRequested } from '@/lib/analytics'

export function AuctionApprovalForm({ lotSlug }: { lotSlug?: string } = {}) {
  const phoneId = useId()
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [submitted, setSubmitted] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const phone = new FormData(event.currentTarget).get('phone')
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/auction-action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'approval', phone }),
      })
      if (!response.ok) {
        const data = await response.json()
        setError(data.error ?? 'Não foi possível enviar a solicitação.')
      } else {
        trackAuctionApprovalRequested({ lotSlug })
        setSubmitted(true)
        router.refresh()
      }
    } catch {
      setError('Não foi possível enviar a solicitação. Tente novamente.')
    } finally {
      setBusy(false)
    }
  }

  if (submitted) return <p role="status">Sua solicitação está em análise.</p>
  return (
    <form onSubmit={submit} className="space-y-3">
      <label className="block" htmlFor={phoneId}>
        Número de WhatsApp com DDD
      </label>
      <input
        className="bg-background block rounded-md border px-3 py-2"
        id={phoneId}
        name="phone"
        type="tel"
        autoComplete="tel"
        placeholder="(51) 99999-1234"
        required
        maxLength={25}
      />
      <p className="text-sm">
        A Fazenda usará este número para revisar sua solicitação e combinar os próximos passos se
        você vencer.
      </p>
      <Button type="submit" disabled={busy}>
        Enviar solicitação
      </Button>
      {Boolean(error) && <p role="alert">{error}</p>}
    </form>
  )
}
