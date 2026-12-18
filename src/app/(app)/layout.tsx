import type { ReactNode } from 'react'

import { CookieConsentBanner } from '@/components/analytics/CookieConsentBanner'
import { InitConsent } from '@/components/analytics/InitConsent'
import { AdminBar } from '@/components/AdminBar'
import { Footer } from '@/components/Footer'
import { Header } from '@/components/Header'
import { LivePreviewListener } from '@/components/LivePreviewListener'
import { GA_MEASUREMENT_ID } from '@/lib/analytics'
import { GoogleAnalytics } from '@next/third-parties/google'
import { Providers } from '@/providers'
import { InitTheme } from '@/providers/Theme/InitTheme'
import { GeistSans } from 'geist/font/sans'
import { GeistMono } from 'geist/font/mono'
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
  title: {
    default: 'Fazenda Lermen — Genética Angus, Texel REAL & Crioulo GILAR',
    template: '%s | Fazenda Lermen',
  },
  description:
    'Empresa familiar administrada por Renato Lermen. Venda de cordeiros Texel, carneiros reprodutores afixo REAL, bovinos Angus e Red Angus PO, cavalo Crioulo afixo GILAR e agricultura de arroz e soja.',
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      className={[GeistSans.variable, GeistMono.variable].filter(Boolean).join(' ')}
      lang="pt-BR"
      suppressHydrationWarning
    >
      <head>
        <InitTheme />
        <InitConsent />
        <link href="/favicon.ico" rel="icon" sizes="32x32" />
      </head>
      <body>
        <Providers>
          <AdminBar />
          <LivePreviewListener />

          <Header />
          <main>{children}</main>
          <Footer />
          <CookieConsentBanner />
        </Providers>
        {GA_MEASUREMENT_ID ? <GoogleAnalytics gaId={GA_MEASUREMENT_ID} /> : null}
      </body>
    </html>
  )
}
