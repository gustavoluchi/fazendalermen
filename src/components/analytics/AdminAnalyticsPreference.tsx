'use client'

import { useSyncExternalStore } from 'react'
import {
  getAnalyticsConsent,
  setAnalyticsConsent,
  subscribeAnalyticsConsent,
} from '@/lib/analyticsConsent'

export function AdminAnalyticsPreference() {
  const consent = useSyncExternalStore(
    subscribeAnalyticsConsent,
    getAnalyticsConsent,
    () => 'unset',
  )

  return (
    <label>
      <input
        type="checkbox"
        checked={consent === 'granted'}
        onChange={(event) =>
          setAnalyticsConsent(event.currentTarget.checked ? 'granted' : 'denied')
        }
      />{' '}
      Permitir cookies de análise e métricas de desempenho
    </label>
  )
}
