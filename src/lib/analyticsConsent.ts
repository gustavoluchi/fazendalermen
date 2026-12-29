export const CONSENT_STORAGE_KEY = 'fazendalermen_cookie_consent'
const consentChanged = 'fazendalermen:analytics-consent'

export type ConsentStatus = 'granted' | 'denied'

export function getAnalyticsConsent(): ConsentStatus | 'unset' {
  try {
    const status = window.localStorage.getItem(CONSENT_STORAGE_KEY)
    if (status === 'granted' || status === 'denied') return status
  } catch {
    // Storage may be unavailable in restricted browsing modes.
  }

  return 'unset'
}

export function setAnalyticsConsent(status: ConsentStatus) {
  try {
    window.localStorage.setItem(CONSENT_STORAGE_KEY, status)
  } catch {
    // With no saved consent, optional collection stays disabled.
  }

  window.dispatchEvent(new Event(consentChanged))
}

export function subscribeAnalyticsConsent(callback: () => void) {
  function onStorage(event: StorageEvent) {
    if (
      event.storageArea === window.localStorage &&
      (event.key === CONSENT_STORAGE_KEY || event.key === null)
    )
      callback()
  }

  window.addEventListener(consentChanged, callback)
  window.addEventListener('storage', onStorage)
  return () => {
    window.removeEventListener(consentChanged, callback)
    window.removeEventListener('storage', onStorage)
  }
}
