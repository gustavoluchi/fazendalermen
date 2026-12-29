'use client'

import { useEffect } from 'react'
import { reportBrowserBoundary } from '@/lib/browserMonitoring/client'

export default function AdminError({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => reportBrowserBoundary(error), [error])

  return (
    <main role="alert">
      <h1>Não foi possível carregar o painel</h1>
      <button onClick={reset} type="button">
        Tentar novamente
      </button>
    </main>
  )
}
