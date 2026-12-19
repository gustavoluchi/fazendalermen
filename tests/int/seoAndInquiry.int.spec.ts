import { describe, expect, it, vi } from 'vitest'

import robots from '@/app/robots'
import sitemap from '@/app/(app)/sitemap'
import { productInquiryMessage } from '@/lib/productInquiry'

describe('SEO and product WhatsApp inquiry', () => {
  it('formats product WhatsApp inquiry messages cleanly with and without optional details', () => {
    const full = productInquiryMessage({
      title: 'Carneiro Reprodutor Texel PO',
      tattoo: 'REAL 412',
      variantLabel: 'Animal Individual',
      priceInBRL: 680000,
    })
    expect(full).toContain('Carneiro Reprodutor Texel PO — REAL 412 (Animal Individual)')
    expect(full).toContain('R$\u00a06.800,00')
    expect(full).toContain('disponibilidade')

    const noDupTattoo = productInquiryMessage({
      title: 'Carneiro Texel REAL 412',
      tattoo: 'REAL 412',
      priceInBRL: null,
    })
    expect(noDupTattoo).not.toContain('REAL 412 — REAL 412')
    expect(noDupTattoo).not.toContain('anunciado por')
  })

  it('generates robots.txt disallowing private routes and pointing to canonical sitemap', () => {
    vi.stubEnv('NEXT_PUBLIC_SERVER_URL', 'https://fazendalermen.com.br')
    try {
      const result = robots()
      expect(result.host).toBe('https://fazendalermen.com.br')
      expect(result.sitemap).toBe('https://fazendalermen.com.br/sitemap.xml')
      const rule = Array.isArray(result.rules) ? result.rules[0] : result.rules
      expect(rule?.disallow).toContain('/minha-conta')
      expect(rule?.disallow).toContain('/finalizar-compra')
      expect(rule?.disallow).toContain('/admin')
      expect(rule?.disallow).toContain('/pedidos')
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('generates sitemap entries including core public and legal routes', async () => {
    vi.stubEnv('NEXT_PUBLIC_SERVER_URL', 'https://fazendalermen.com.br')
    vi.stubEnv('SKIP_STATIC_PAGES', '1')
    try {
      const entries = await sitemap()
      const urls = entries.map((entry) => entry.url)
      expect(urls).toContain('https://fazendalermen.com.br/')
      expect(urls).toContain('https://fazendalermen.com.br/loja')
      expect(urls).toContain('https://fazendalermen.com.br/como-comprar')
      expect(urls).toContain('https://fazendalermen.com.br/perguntas-frequentes')
      expect(urls).toContain('https://fazendalermen.com.br/termos-e-condicoes')
      expect(urls).toContain('https://fazendalermen.com.br/politica-de-privacidade')
    } finally {
      vi.unstubAllEnvs()
    }
  })
})
