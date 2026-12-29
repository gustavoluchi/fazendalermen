import { GoogleAnalytics } from '@next/third-parties/google'
import { GeistMono } from 'geist/font/mono'
import { GeistSans } from 'geist/font/sans'
import type { ReactNode } from 'react'
import { CookieConsentBanner } from '@/components/analytics/CookieConsentBanner'
import { InitConsent } from '@/components/analytics/InitConsent'
import { BrowserVitals } from '@/components/browserMonitoring/BrowserVitals'
import { Footer } from '@/components/Footer'
import { Header } from '@/components/Header'
import { LivePreviewListener } from '@/components/LivePreviewListener'
import { GA_MEASUREMENT_ID } from '@/lib/analytics'
import { brandIcons } from '@/lib/brandIcons'
import { email as farmEmail, phone as farmPhone } from '@/lib/farmContact'
import { Providers } from '@/providers'
import { getServerSideURL } from '@/utilities/getURL'
import './globals.css'

// Storefront requests depend on current Payload data and checkout query parameters.
export const dynamic = 'force-dynamic'

/* const { SITE_NAME, TWITTER_CREATOR, TWITTER_SITE } = process.env
const baseUrl = process.env.NEXT_PUBLIC_VERCEL_URL
  ? `https://${process.env.NEXT_PUBLIC_VERCEL_URL}`
  : 'http://localhost:3000'
const twitterCreator = TWITTER_CREATOR ? ensureStartsWith(TWITTER_CREATOR, '@') : undefined
const twitterSite = TWITTER_SITE ? ensureStartsWith(TWITTER_SITE, 'https://') : undefined
 */
/* export const metadata = {
  metadataBase: new URL(baseUrl),
  robots: {
    follow: true,
    index: true,
  },
  title: {
    default: SITE_NAME,
    template: `%s | ${SITE_NAME}`,
  },
  ...(twitterCreator &&
    twitterSite && {
      twitter: {
        card: 'summary_large_image',
        creator: twitterCreator,
        site: twitterSite,
      },
    }),
} */

export const metadata = {
  icons: brandIcons,
  metadataBase: new URL(getServerSideURL()),
  title: {
    default: 'Fazenda Lermen — Genética Angus, Texel REAL & Crioulo GILAR',
    template: '%s | Fazenda Lermen',
  },
  description:
    'Empresa familiar administrada por Renato Lermen. Venda de cordeiros Texel, carneiros reprodutores afixo REAL, bovinos Angus e Red Angus PO, cavalo Crioulo afixo GILAR e agricultura de arroz e soja.',
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const siteUrl = getServerSideURL().replace(/\/+$/, '')
  const organizationJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'Fazenda Lermen',
    url: siteUrl,
    email: farmEmail,
    telephone: `+55 ${farmPhone.replace(/[()]/g, '')}`,
    description: metadata.description,
  }

  return (
    <html
      className={[GeistSans.variable, GeistMono.variable].filter(Boolean).join(' ')}
      data-theme="light"
      lang="pt-BR"
      suppressHydrationWarning
    >
      <head>
        <InitConsent />
        <script
          // biome-ignore lint/security/noDangerouslySetInnerHtml: Escaped JSON-LD structured data for SEO
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(organizationJsonLd).replace(/</g, '\\u003c'),
          }}
          type="application/ld+json"
        />
      </head>
      <body>
        <BrowserVitals />
        <Providers>
          <LivePreviewListener />

          <Header />
          <main>{children}</main>
          <Footer />
          <CookieConsentBanner
            browserMonitoringEnabled={process.env.BROWSER_MONITORING_ENABLED === 'true'}
          />
        </Providers>
        {GA_MEASUREMENT_ID ? <GoogleAnalytics gaId={GA_MEASUREMENT_ID} /> : null}
      </body>
    </html>
  )
}
