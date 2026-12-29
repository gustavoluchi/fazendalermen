import { installBrowserErrorListeners } from './lib/browserMonitoring/client'
import { initializePerformanceConsent } from './lib/browserMonitoring/consent'

initializePerformanceConsent()
installBrowserErrorListeners()
