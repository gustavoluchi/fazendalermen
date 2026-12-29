'use client'

import { useEffect } from 'react'
import { reportBrowserBoundary } from '@/lib/browserMonitoring/client'

export default function PageError({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => reportBrowserBoundary(error), [error])

  return (
    <div className="border-border bg-card mx-auto my-4 flex max-w-xl flex-col rounded-lg border p-8 md:p-12">
      <h2 className="text-xl font-bold">Ops! Algo deu errado</h2>
      <p className="my-2">
        Ocorreu um problema na nossa loja. Pode ser algo temporário — tente novamente em instantes.
      </p>
      <button
        className="bg-primary text-primary-foreground hover:bg-primary/90 mx-auto mt-4 flex w-full items-center justify-center rounded-full p-4 tracking-wide"
        onClick={() => reset()}
        type="button"
      >
        Tentar novamente
      </button>
    </div>
  )
}
