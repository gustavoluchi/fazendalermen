import Script from 'next/script'
import type React from 'react'

import { CONSENT_STORAGE_KEY, GA_MEASUREMENT_ID } from '@/lib/analytics'

/**
 * Sets Google Consent Mode v2 defaults before gtag.js initializes.
 * Respects any previously stored LGPD consent preference in localStorage.
 */
export const InitConsent: React.FC = () => {
  if (!GA_MEASUREMENT_ID) return null

  return (
    // biome-ignore lint/correctness/useUniqueElementIds: Next.js Script requires a deterministic literal id for deduplication
    <Script id="ga-consent-default" strategy="beforeInteractive">
      {`
  (function () {
    window.dataLayer = window.dataLayer || [];
    function gtag(){window.dataLayer.push(arguments);}
    var stored = null;
    try {
      stored = window.localStorage.getItem('${CONSENT_STORAGE_KEY}');
    } catch (e) {}
    var analyticsStorage = stored === 'granted' ? 'granted' : 'denied';
    gtag('consent', 'default', {
      analytics_storage: analyticsStorage,
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
      wait_for_update: stored ? 0 : 500
    });
  })();
  `}
    </Script>
  )
}
