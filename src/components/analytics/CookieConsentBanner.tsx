'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import { Button } from '@/components/ui/button'
import {
  GA_MEASUREMENT_ID,
  OPEN_COOKIE_PREFERENCES_EVENT,
  updateAnalyticsConsent,
} from '@/lib/analytics'
import {
  type ConsentStatus,
  getAnalyticsConsent,
  setAnalyticsConsent,
  subscribeAnalyticsConsent,
} from '@/lib/analyticsConsent'

export function CookieConsentBanner({
  browserMonitoringEnabled,
}: {
  browserMonitoringEnabled: boolean
}) {
  const consent = useSyncExternalStore(
    subscribeAnalyticsConsent,
    getAnalyticsConsent,
    () => 'denied',
  )
  const [reopened, setReopened] = useState(false)

  useEffect(() => {
    const handleOpen = () => setReopened(true)
    window.addEventListener(OPEN_COOKIE_PREFERENCES_EVENT, handleOpen)
    return () => window.removeEventListener(OPEN_COOKIE_PREFERENCES_EVENT, handleOpen)
  }, [])

  useEffect(() => {
    if (!GA_MEASUREMENT_ID) return
    return subscribeAnalyticsConsent(() => {
      updateAnalyticsConsent(getAnalyticsConsent() === 'granted' ? 'granted' : 'denied')
    })
  }, [])

  if (!reopened && (consent !== 'unset' || (!GA_MEASUREMENT_ID && !browserMonitoringEnabled)))
    return null

  function handleDecision(status: ConsentStatus) {
    setAnalyticsConsent(status)
    setReopened(false)
  }

  return (
    <aside
      aria-label="Preferências de cookies"
      className="bg-background/95 supports-[backdrop-filter]:bg-background/85 fixed inset-x-0 bottom-0 z-50 border-t shadow-lg backdrop-blur"
    >
      <div className="container flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-muted-foreground max-w-2xl text-sm">
          Com sua autorização, usamos cookies de análise (Google Analytics) e métricas de desempenho
          para melhorar a loja e o painel administrativo.
          {reopened && consent !== 'unset' ? (
            <span className="text-foreground ml-1 font-medium">
              Preferência atual: {consent === 'granted' ? 'Aceito' : 'Recusado'}.
            </span>
          ) : null}
        </p>
        <div className="flex shrink-0 items-center gap-2">
          <Button onClick={() => handleDecision('denied')} size="sm" variant="outline">
            Recusar
          </Button>
          <Button onClick={() => handleDecision('granted')} size="sm" variant="default">
            Aceitar
          </Button>
        </div>
      </div>
    </aside>
  )
}
