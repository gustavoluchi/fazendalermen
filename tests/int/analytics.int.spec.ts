import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const sendGAEventMock = vi.fn()

vi.mock('@next/third-parties/google', () => ({
  sendGAEvent: (...args: unknown[]) => sendGAEventMock(...args),
}))

import {
  cartItemToGAItem,
  centavosToBRL,
  getGAMeasurementId,
  productToGAItem,
  trackAddToCart,
  trackContactClick,
  trackOrderRequested,
  trackSearch,
  updateAnalyticsConsent,
} from '../../src/lib/analytics'
import type { CartItem } from '../../src/components/Cart'
import type { Product, Variant } from '../../src/payload-types'

describe('GA4 analytics helpers', () => {
  const originalEnv = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID

  beforeEach(() => {
    sendGAEventMock.mockClear()
    process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID = 'G-TEST12345'
  })

  afterEach(() => {
    if (originalEnv === undefined) {
      delete process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID
    } else {
      process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID = originalEnv
    }
  })

  it('validates GA4 Measurement IDs', () => {
    process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID = 'G-ABC123XYZ'
    expect(getGAMeasurementId()).toBe('G-ABC123XYZ')

    process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID = '  '
    expect(getGAMeasurementId()).toBeUndefined()

    process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID = 'UA-12345-1'
    expect(getGAMeasurementId()).toBeUndefined()
  })

  it('converts centavos to BRL decimals', () => {
    expect(centavosToBRL(540000)).toBe(5400)
    expect(centavosToBRL(12345)).toBe(123.45)
    expect(centavosToBRL(0)).toBe(0)
    expect(centavosToBRL(undefined)).toBeUndefined()
    expect(centavosToBRL(null)).toBeUndefined()
  })

  it('formats product and variant into a GA4 item without PII', () => {
    const product = {
      id: 42,
      slug: 'cordeiros-texel',
      title: 'Cordeiros Texel',
      priceInBRL: 115000,
      enableVariants: true,
      livestock: {
        breed: 'texel',
        affix: 'REAL',
        animalCategory: 'cordeiro',
      },
    } as Product

    const variant = {
      id: 7,
      title: 'Lote 5 Cabeças',
      priceInBRL: 540000,
      options: [{ id: 1, label: 'Lote 5 Cabeças', value: '5', variantType: 1, createdAt: '', updatedAt: '' }],
    } as Variant

    expect(productToGAItem(product, { variant, quantity: 2 })).toStrictEqual({
      item_id: '42',
      item_name: 'Cordeiros Texel',
      item_brand: 'REAL',
      item_category: 'texel',
      item_category2: 'cordeiro',
      item_variant: 'Lote 5 Cabeças',
      price: 5400,
      quantity: 2,
    })
  })

  it('emits generate_lead (not purchase) for pending order requests', () => {
    const item = {
      id: 'ci-1',
      quantity: 2,
      product: {
        id: 42,
        slug: 'cordeiros-texel',
        title: 'Cordeiros Texel',
        priceInBRL: 540000,
      } as Product,
      variant: null,
    } as CartItem

    expect(cartItemToGAItem(item)).toMatchObject({
      item_id: '42',
      item_name: 'Cordeiros Texel',
      price: 5400,
      quantity: 2,
    })

    trackOrderRequested({
      orderId: 108,
      items: [item],
      subtotalInCentavos: 1080000,
    })

    expect(sendGAEventMock).toHaveBeenCalledWith('event', 'generate_lead', {
      currency: 'BRL',
      value: 10800,
      lead_type: 'order_request',
      order_id: '108',
      items: [
        {
          item_id: '42',
          item_name: 'Cordeiros Texel',
          price: 5400,
          quantity: 2,
        },
      ],
    })
  })

  it('tracks add_to_cart, contact_click, search, and consent updates', () => {
    trackAddToCart({
      product: { id: 10, title: 'Carneiro REAL 412', priceInBRL: 680000 } as Product,
      quantity: 1,
    })
    expect(sendGAEventMock).toHaveBeenCalledWith('event', 'add_to_cart', {
      currency: 'BRL',
      value: 6800,
      items: [{ item_id: '10', item_name: 'Carneiro REAL 412', price: 6800, quantity: 1 }],
    })

    trackContactClick({
      channel: 'whatsapp',
      placement: 'checkout_confirmation',
      orderId: 108,
    })
    expect(sendGAEventMock).toHaveBeenCalledWith('event', 'contact_click', {
      channel: 'whatsapp',
      placement: 'checkout_confirmation',
      order_id: '108',
    })

    trackSearch('  Texel  ')
    expect(sendGAEventMock).toHaveBeenCalledWith('event', 'search', { search_term: 'Texel' })

    updateAnalyticsConsent('granted')
    expect(sendGAEventMock).toHaveBeenCalledWith('consent', 'update', {
      analytics_storage: 'granted',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
    })
  })

  it('no-ops when NEXT_PUBLIC_GA_MEASUREMENT_ID is unset', () => {
    delete process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID

    trackSearch('Angus')
    updateAnalyticsConsent('granted')
    expect(sendGAEventMock).not.toHaveBeenCalled()
  })
})
