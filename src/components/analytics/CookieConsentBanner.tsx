'use client'

import type React from 'react'
import { useEffect, useState, useSyncExternalStore } from 'react'

import { Button } from '@/components/ui/button'
import {
  CONSENT_STORAGE_KEY,
  type ConsentStatus,
  GA_MEASUREMENT_ID,
  OPEN_COOKIE_PREFERENCES_EVENT,
  updateAnalyticsConsent,
} from '@/lib/analytics'

const listeners = new Set<() => void>()

function subscribe(callback: () => void) {
  listeners.add(callback)
  window.addEventListener('storage', callback)
  return () => {
    listeners.delete(callback)
    window.removeEventListener('storage', callback)
  }
}

function getClientSnapshot(): ConsentStatus | 'unset' {
  try {
    const stored = window.localStorage.getItem(CONSENT_STORAGE_KEY)
    if (stored === 'granted' || stored === 'denied') return stored
  } catch {
    // Ignore storage errors in restricted browsing modes
  }
  return 'unset'
}

function getServerSnapshot(): ConsentStatus | 'unset' {
  return 'denied'
}

export const CookieConsentBanner: React.FC = () => {
  const consent = useSyncExternalStore(subscribe, getClientSnapshot, getServerSnapshot)
  const [reopened, setReopened] = useState(false)

  useEffect(() => {
    const handleOpen = () => setReopened(true)
    window.addEventListener(OPEN_COOKIE_PREFERENCES_EVENT, handleOpen)
    return () => {
      window.removeEventListener(OPEN_COOKIE_PREFERENCES_EVENT, handleOpen)
    }
  }, [])

  if (!GA_MEASUREMENT_ID || (consent !== 'unset' && !reopened)) return null

  function handleDecision(status: ConsentStatus) {
    try {
      window.localStorage.setItem(CONSENT_STORAGE_KEY, status)
    } catch {
      // Ignore storage failures in restricted browsing modes
    }
    updateAnalyticsConsent(status)
    setReopened(false)
    listeners.forEach((listener) => {
      listener()
    })
  }

  return (
    <aside
      aria-label="Preferências de cookies"
      className="bg-background/95 supports-[backdrop-filter]:bg-background/85 fixed inset-x-0 bottom-0 z-50 border-t shadow-lg backdrop-blur"
    >
      <div className="container flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-muted-foreground max-w-2xl text-sm">
          Utilizamos cookies de análise (Google Analytics) para entender como o site é utilizado e
          melhorar sua experiência, em conformidade com a LGPD. Nenhum dado pessoal identificável é
          enviado.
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
