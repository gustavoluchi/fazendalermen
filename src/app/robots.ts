import type { MetadataRoute } from 'next'

import { getServerSideURL } from '@/utilities/getURL'

export default function robots(): MetadataRoute.Robots {
  const baseUrl = getServerSideURL().replace(/\/+$/, '')

  return {
    host: baseUrl,
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [
          '/admin',
          '/api/',
          '/minha-conta',
          '/pedidos',
          '/entrar',
          '/criar-conta',
          '/sair',
          '/esqueci-minha-senha',
          '/redefinir-senha',
          '/finalizar-compra',
          '/buscar-pedido',
          '/consentimento',
          '/next/',
        ],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  }
}
