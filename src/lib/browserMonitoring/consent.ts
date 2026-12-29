import { getAnalyticsConsent, subscribeAnalyticsConsent } from '@/lib/analyticsConsent'

let grantedSince = Number.POSITIVE_INFINITY

export function initializePerformanceConsent() {
  if (getAnalyticsConsent() === 'granted') grantedSince = 0
  subscribeAnalyticsConsent(() => {
    if (getAnalyticsConsent() !== 'granted') {
      grantedSince = Number.POSITIVE_INFINITY
    } else if (!Number.isFinite(grantedSince)) {
      grantedSince = performance.now()
    }
  })
}

export function mayReportPerformance(navigationStart: number) {
  return getAnalyticsConsent() === 'granted' && navigationStart >= grantedSince
}
