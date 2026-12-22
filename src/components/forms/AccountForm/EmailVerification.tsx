'use client'

import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { authClient } from '@/lib/auth/client'

export function EmailVerification({
  email,
  verified,
  callbackURL,
}: {
  email: string
  verified: boolean
  callbackURL?: string
}) {
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error' | 'limited'>('idle')
  const [waiting, setWaiting] = useState(false)
  useEffect(() => {
    if (!waiting) return
    const timer = setTimeout(() => setWaiting(false), 60000)
    return () => clearTimeout(timer)
  }, [waiting])

  async function resend() {
    setState('sending')
    try {
      const { error } = await authClient.sendVerificationEmail({ email, callbackURL })
      if (error?.status === 429) {
        setState('limited')
        setWaiting(true)
      } else if (error) {
        setState('error')
      } else {
        setState('sent')
        setWaiting(true)
      }
    } catch {
      setState('error')
    }
  }

  if (verified) return <p className="text-sm font-medium">E-mail verificado</p>
  return (
    <section className="bg-card space-y-3 rounded-lg border p-4 text-sm">
      <h2 className="font-semibold">Confirme seu e-mail</h2>
      <p className="wrap-break-word" role="status">
        {state === 'sent'
          ? `Enviamos um link para ${email}. Confira também a pasta de spam.`
          : state === 'error'
            ? 'Não foi possível enviar o link. Atualize a página e tente novamente.'
            : state === 'limited' && waiting
              ? 'Aguarde um minuto antes de tentar novamente.'
              : `Use o link enviado para ${email}. Ele vale por uma hora.`}
      </p>
      <Button type="button" disabled={waiting || state === 'sending'} onClick={resend}>
        {state === 'sending' ? 'Enviando…' : 'Reenviar confirmação'}
      </Button>
    </section>
  )
}
