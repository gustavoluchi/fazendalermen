'use client'

import { useEffect } from 'react'
import { reportBrowserBoundary } from '@/lib/browserMonitoring/client'

export default function GlobalError({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => reportBrowserBoundary(error), [error])

  return (
    <html lang="pt-BR">
      <body>
        <main role="alert">
          <h1>Não foi possível carregar a página</h1>
          <button onClick={reset} type="button">
            Tentar novamente
          </button>
        </main>
      </body>
    </html>
  )
}
