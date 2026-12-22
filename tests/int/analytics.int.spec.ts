import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const sendGAEventMock = vi.fn()

vi.mock('@next/third-parties/google', () => ({
  sendGAEvent: (...args: unknown[]) => sendGAEventMock(...args),
}))

import {
  CONSENT_STORAGE_KEY,
  cartItemToGAItem,
  centavosToBRL,
  getGAClientId,
  getGAMeasurementId,
  parseGAClientIdFromCookie,
  productToGAItem,
  trackAddToCart,
  trackAuctionApprovalRequested,
  trackContactClick,
  trackOrderRequested,
  trackPlaceBid,
  trackSearch,
  updateAnalyticsConsent,
} from '../../src/lib/analytics'
import {
  getGA4DataApiConfig,
  getStorefrontAnalyticsSummary,
  resetGA4DataApiCache,
} from '../../src/lib/ga4DataApi'
import {
  parseGAClientId,
  sendMeasurementProtocolEvent,
  sendServerAuctionWon,
  sendServerPurchase,
} from '../../src/lib/ga4MeasurementProtocol'
import type { CartItem } from '../../src/components/Cart'
import type { Order, Product, Variant } from '../../src/payload-types'
import { generateKeyPairSync } from 'node:crypto'
import type { Payload } from 'payload'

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

  it('parses GA4 client IDs and gates getGAClientId behind LGPD consent', () => {
    expect(parseGAClientIdFromCookie('foo=bar; _ga=GA1.1.1234567890.1700000000; baz=1')).toBe(
      '1234567890.1700000000',
    )
    expect(parseGAClientIdFromCookie('_ga=invalid')).toBeUndefined()
    expect(parseGAClientId('1234567890.1700000000')).toBe('1234567890.1700000000')
    expect(parseGAClientId('not-a-client-id')).toBeUndefined()

    const storage = new Map<string, string>()
    const originalLocalStorage = Object.getOwnPropertyDescriptor(window, 'localStorage')
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      value: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => {
          storage.set(key, value)
        },
        removeItem: (key: string) => {
          storage.delete(key)
        },
      },
    })
    const cookieSpy = vi
      .spyOn(document, 'cookie', 'get')
      .mockReturnValue('_ga=GA1.1.987654321.1700000001')
    try {
      window.localStorage.setItem(CONSENT_STORAGE_KEY, 'denied')
      expect(getGAClientId()).toBeUndefined()

      window.localStorage.setItem(CONSENT_STORAGE_KEY, 'granted')
      expect(getGAClientId()).toBe('987654321.1700000001')
    } finally {
      cookieSpy.mockRestore()
      if (originalLocalStorage) {
        Object.defineProperty(window, 'localStorage', originalLocalStorage)
      }
    }
  })

  it('tracks auction approval requests and bids', () => {
    trackAuctionApprovalRequested({ lotSlug: 'touro-angus-01' })
    expect(sendGAEventMock).toHaveBeenCalledWith('event', 'auction_approval_requested', {
      lot_slug: 'touro-angus-01',
    })

    trackPlaceBid({
      auctionId: 12,
      productId: 99,
      productTitle: 'Touro Angus PO',
      amountInCentavos: 1250000,
    })
    expect(sendGAEventMock).toHaveBeenCalledWith('event', 'place_bid', {
      auction_id: '12',
      item_id: '99',
      item_name: 'Touro Angus PO',
      currency: 'BRL',
      value: 12500,
    })
  })
})

describe('GA4 Measurement Protocol', () => {
  it('skips when unconfigured or clientId is invalid', async () => {
    const fetchMock = vi.fn()
    const unconfigured = await sendMeasurementProtocolEvent(
      { clientId: '123.456', events: [{ name: 'purchase' }] },
      { fetchFn: fetchMock, measurementId: 'G-TEST12345', apiSecret: '' },
    )
    expect(unconfigured).toStrictEqual({ ok: false, skipped: 'unconfigured' })

    const invalidClient = await sendMeasurementProtocolEvent(
      { clientId: 'bad', events: [{ name: 'purchase' }] },
      { fetchFn: fetchMock, measurementId: 'G-TEST12345', apiSecret: 'secret' },
    )
    expect(invalidClient).toStrictEqual({ ok: false, skipped: 'invalid_client_id' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('sends purchase once and marks gaPurchaseSent true', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }))
    const updateMock = vi.fn().mockResolvedValue({})
    const findMock = vi.fn().mockResolvedValue({ docs: [{ id: 42, title: 'Cordeiro Texel' }] })
    const logger = { info: vi.fn(), warn: vi.fn() }
    const payload = { find: findMock, update: updateMock, logger } as unknown as Payload

    const order = {
      id: 77,
      amount: 540000,
      negotiatedAmount: 500000,
      freightQuoteAmount: 30000,
      gaClientId: '1234567890.1700000000',
      gaPurchaseSent: false,
      items: [{ product: 42, quantity: 2 }],
    } as Order

    const sent = await sendServerPurchase(payload, order, {
      fetchFn: fetchMock,
      measurementId: 'G-TEST12345',
      apiSecret: 'mp-secret',
    })
    expect(sent).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)

    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toContain('measurement_id=G-TEST12345')
    expect(url).toContain('api_secret=mp-secret')
    expect(JSON.parse(init.body)).toStrictEqual({
      client_id: '1234567890.1700000000',
      events: [
        {
          name: 'purchase',
          params: {
            transaction_id: '77',
            currency: 'BRL',
            value: 5000,
            shipping: 300,
            items: [{ item_id: '42', item_name: 'Cordeiro Texel', quantity: 2 }],
          },
        },
      ],
    })
    expect(updateMock).toHaveBeenCalledWith({
      collection: 'orders',
      id: 77,
      data: { gaPurchaseSent: true },
      context: { skipOrderSideEffects: true },
      overrideAccess: true,
    })

    // Already sent -> skipped
    const skipped = await sendServerPurchase(payload, { ...order, gaPurchaseSent: true }, {
      fetchFn: fetchMock,
      measurementId: 'G-TEST12345',
      apiSecret: 'mp-secret',
    })
    expect(skipped).toBe(false)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('sends auction_won when gaClientId is present', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }))
    const payload = { logger: { info: vi.fn(), warn: vi.fn() } } as unknown as Payload
    const order = {
      id: 88,
      amount: 950000,
      gaClientId: '1234567890.1700000000',
    } as Order

    const sent = await sendServerAuctionWon(
      payload,
      { auctionId: 5, order, productId: 99 },
      { fetchFn: fetchMock, measurementId: 'G-TEST12345', apiSecret: 'mp-secret' },
    )
    expect(sent).toBe(true)
    const body = JSON.parse(fetchMock.mock.calls[0][1].body)
    expect(body.events[0]).toStrictEqual({
      name: 'auction_won',
      params: {
        auction_id: '5',
        order_id: '88',
        item_id: '99',
        currency: 'BRL',
        value: 9500,
      },
    })
  })
})

describe('GA4 Data API v1 client', () => {
  afterEach(() => {
    resetGA4DataApiCache()
  })

  it('parses service account JSON and returns null when missing/invalid', () => {
    expect(getGA4DataApiConfig({})).toBeNull()
    expect(getGA4DataApiConfig({ GA4_PROPERTY_ID: 'abc' })).toBeNull()

    const config = getGA4DataApiConfig({
      GA4_PROPERTY_ID: '123456789',
      GA4_SERVICE_ACCOUNT_JSON: JSON.stringify({
        client_email: 'sa@project.iam.gserviceaccount.com',
        private_key: 'line1\\nline2',
      }),
    })
    expect(config).toStrictEqual({
      propertyId: '123456789',
      clientEmail: 'sa@project.iam.gserviceaccount.com',
      privateKey: 'line1\nline2',
    })
  })

  it('exchanges a signed JWT and parses 4 GA4 runReport responses', async () => {
    const { privateKey } = generateKeyPairSync('rsa', {
      modulusLength: 2048,
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      publicKeyEncoding: { type: 'spki', format: 'pem' },
    })

    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (url === 'https://oauth2.googleapis.com/token') {
        return new Response(JSON.stringify({ access_token: 'ga-token-123', expires_in: 3600 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }

      const body = JSON.parse(String(init?.body))
      if (!body.dimensions) {
        return new Response(
          JSON.stringify({
            rows: [
              {
                metricValues: [
                  { value: '120' },
                  { value: '95' },
                  { value: '340' },
                  { value: '80' },
                  { value: '0.6667' },
                ],
              },
            ],
          }),
          { status: 200 },
        )
      }
      if (body.dimensions[0].name === 'eventName') {
        return new Response(
          JSON.stringify({
            rows: [
              {
                dimensionValues: [{ value: 'generate_lead' }],
                metricValues: [{ value: '7' }, { value: '14000' }],
              },
            ],
          }),
          { status: 200 },
        )
      }
      if (body.dimensions[0].name === 'pagePath') {
        return new Response(
          JSON.stringify({
            rows: [
              {
                dimensionValues: [{ value: '/loja' }, { value: 'Loja' }],
                metricValues: [{ value: '180' }],
              },
            ],
          }),
          { status: 200 },
        )
      }
      return new Response(
        JSON.stringify({
          rows: [
            {
              dimensionValues: [{ value: 'Organic Search' }],
              metricValues: [{ value: '70' }, { value: '60' }],
            },
          ],
        }),
        { status: 200 },
      )
    })

    const summary = await getStorefrontAnalyticsSummary(
      { days: 30, topLimit: 5 },
      {
        fetchFn: fetchMock,
        config: {
          propertyId: '987654321',
          clientEmail: 'sa@project.iam.gserviceaccount.com',
          privateKey,
        },
      },
    )

    expect(fetchMock).toHaveBeenCalledTimes(5)
    expect(String(fetchMock.mock.calls[0][1]?.body)).toContain(
      'grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer',
    )
    expect(summary).toStrictEqual({
      configured: true,
      periodDays: 30,
      overview: {
        sessions: 120,
        totalUsers: 95,
        screenPageViews: 340,
        engagedSessions: 80,
        engagementRate: 0.6667,
      },
      funnelEvents: {
        generate_lead: { count: 7, value: 14000 },
      },
      topPages: [{ path: '/loja', title: 'Loja', views: 180 }],
      trafficSources: [{ channel: 'Organic Search', sessions: 70, users: 60 }],
    })
  })
})
