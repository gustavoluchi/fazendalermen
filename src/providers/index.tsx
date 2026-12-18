import { AuthProvider } from '@/providers/Auth'
import { EcommerceProvider } from '@payloadcms/plugin-ecommerce/client/react'
import { currenciesConfig } from '@/lib/currencies'
import type React from 'react'

import { CartAccessProvider } from './CartAccess'
import { HeaderThemeProvider } from './HeaderTheme'
import { ThemeProvider } from './Theme'
import { SonnerProvider } from '@/providers/Sonner'

export const Providers: React.FC<{
  children: React.ReactNode
}> = ({ children }) => {
  return (
    <ThemeProvider>
      <AuthProvider>
        <HeaderThemeProvider>
          <SonnerProvider />
          <EcommerceProvider
            currenciesConfig={currenciesConfig}
            enableVariants={true}
            api={{
              cartsFetchQuery: {
                depth: 3,
                select: { items: true, subtotal: true, updatedAt: true },
                populate: {
                  products: {
                    slug: true,
                    title: true,
                    gallery: true,
                    inventory: true,
                    priceInBRL: true,
                  },
                  variants: {
                    options: true,
                    title: true,
                    inventory: true,
                    priceInBRL: true,
                  },
                },
              },
            }}
            syncLocalStorage={{ key: 'cart' }}
          >
            <CartAccessProvider>{children}</CartAccessProvider>
          </EcommerceProvider>
        </HeaderThemeProvider>
      </AuthProvider>
    </ThemeProvider>
  )
}
