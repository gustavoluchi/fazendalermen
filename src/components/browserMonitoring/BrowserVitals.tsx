'use client'

import { useReportWebVitals } from 'next/web-vitals'
import type { ReactNode } from 'react'
import { sendBrowserEvent } from '@/lib/browserMonitoring/client'
import { mayReportPerformance } from '@/lib/browserMonitoring/consent'
import { browserRoute } from '@/lib/browserMonitoring/events'

const reported = new Set<string>()
const initialRoute =
  typeof window === 'undefined' ? undefined : browserRoute(window.location.pathname)

const report: Parameters<typeof useReportWebVitals>[0] = (metric) => {
  if (metric.name !== 'LCP' && metric.name !== 'INP' && metric.name !== 'CLS') return
  if (!mayReportPerformance(metric.navigationStartTime ?? 0)) return
  if (reported.has(metric.id) || reported.size >= 60) return

  const route = metric.navigationURL
    ? browserRoute(new URL(metric.navigationURL, window.location.origin).pathname)
    : initialRoute
  if (!route) return

  reported.add(metric.id)
  sendBrowserEvent({ kind: 'vital', metric: metric.name, value: metric.value, route })
}

export function BrowserVitals() {
  useReportWebVitals(report)
  return null
}

export function AdminBrowserMonitoring({ children }: { children: ReactNode }) {
  return (
    <>
      <BrowserVitals />
      {children}
    </>
  )
}
