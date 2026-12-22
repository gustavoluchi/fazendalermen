import { sendGAEvent } from '@next/third-parties/google'

import type { CartItem } from '@/components/Cart'
import { getOffers } from '@/lib/offers'
import type { Product, Variant } from '@/payload-types'

export const CONSENT_STORAGE_KEY = 'fazendalermen_cookie_consent'
export const OPEN_COOKIE_PREFERENCES_EVENT = 'fazendalermen:open-cookie-preferences'

export type ConsentStatus = 'granted' | 'denied'

const GA_ID_PATTERN = /^G-[A-Z0-9]+$/i
export const GA_CLIENT_ID_PATTERN = /^\d{1,20}\.\d{1,20}$/

export function getGAMeasurementId(): string | undefined {
  const raw = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim()
  if (!raw || !GA_ID_PATTERN.test(raw)) return undefined
  return raw
}

export const GA_MEASUREMENT_ID = getGAMeasurementId()

export function openCookiePreferences(): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(OPEN_COOKIE_PREFERENCES_EVENT))
}

export function parseGAClientIdFromCookie(cookieString: string): string | undefined {
  if (!cookieString) return undefined
  const match = cookieString.match(/(?:^|;\s*)_ga=GA\d+\.\d+\.(\d{1,20}\.\d{1,20})(?:;|$)/)
  return match?.[1]
}

export function getGAClientId(): string | undefined {
  if (typeof window === 'undefined' || !getGAMeasurementId()) return undefined
  try {
    if (window.localStorage.getItem(CONSENT_STORAGE_KEY) !== 'granted') return undefined
  } catch {
    return undefined
  }
  return parseGAClientIdFromCookie(document.cookie)
}

export type GAItem = {
  item_id: string
  item_name: string
  item_brand?: string
  item_category?: string
  item_category2?: string
  item_variant?: string
  price?: number
  quantity?: number
}

export function centavosToBRL(amount: number | null | undefined): number | undefined {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) return undefined
  return Math.round(amount) / 100
}

function getVariantLabel(variant?: Partial<Variant> | number | null): string | undefined {
  if (!variant || typeof variant !== 'object') return undefined

  const optionLabels = variant.options
    ?.map((opt) => (typeof opt === 'object' && opt ? opt.label : null))
    .filter((label): label is string => Boolean(label))

  if (optionLabels?.length) return optionLabels.join(', ')
  return variant.title ?? undefined
}

export function productToGAItem(
  product: Partial<Product>,
  options?: {
    variant?: Partial<Variant> | number | null
    quantity?: number
    priceInCentavos?: number | null
  },
): GAItem {
  const variant =
    options?.variant && typeof options.variant === 'object' ? options.variant : undefined

  const rawPrice =
    options?.priceInCentavos !== undefined
      ? options.priceInCentavos
      : product.auctionOnly
        ? undefined
        : (variant?.priceInBRL ?? getOffers(product).low ?? product.priceInBRL)

  const price = centavosToBRL(rawPrice)
  const itemVariant = getVariantLabel(variant)
  const itemBrand = product.livestock?.affix ?? undefined
  const itemCategory = product.livestock?.breed ?? undefined
  const itemCategory2 = product.livestock?.animalCategory ?? undefined

  return {
    item_id: String(product.id ?? product.slug ?? 'unknown'),
    item_name: product.title ?? product.slug ?? 'Produto',
    ...(itemBrand ? { item_brand: itemBrand } : {}),
    ...(itemCategory ? { item_category: itemCategory } : {}),
    ...(itemCategory2 ? { item_category2: itemCategory2 } : {}),
    ...(itemVariant ? { item_variant: itemVariant } : {}),
    ...(price !== undefined ? { price } : {}),
    ...(options?.quantity !== undefined ? { quantity: options.quantity } : {}),
  }
}

export function cartItemToGAItem(item: CartItem, quantityOverride?: number): GAItem | null {
  if (!item?.product || typeof item.product !== 'object') return null

  const quantity = quantityOverride ?? item.quantity ?? 1
  const variant = item.variant && typeof item.variant === 'object' ? item.variant : undefined
  const rawPrice = variant?.priceInBRL ?? item.product.priceInBRL

  return productToGAItem(item.product, {
    variant,
    quantity,
    priceInCentavos: rawPrice,
  })
}

export function cartToGAItems(items?: CartItem[] | null): GAItem[] {
  if (!items?.length) return []
  return items
    .map((item) => cartItemToGAItem(item))
    .filter((gaItem): gaItem is GAItem => gaItem !== null)
}

export function trackEvent(eventName: string, params?: Record<string, unknown>): void {
  if (typeof window === 'undefined' || !getGAMeasurementId()) return
  if (params) {
    sendGAEvent('event', eventName, params)
  } else {
    sendGAEvent('event', eventName)
  }
}

export function updateAnalyticsConsent(status: ConsentStatus): void {
  if (typeof window === 'undefined' || !getGAMeasurementId()) return
  sendGAEvent('consent', 'update', {
    analytics_storage: status,
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
  })
}

// --- Ecommerce & Assisted-Sales Funnel ---

export function trackViewItemList(params: {
  listId: string
  listName: string
  products: Partial<Product>[]
}): void {
  if (!params.products.length) return
  trackEvent('view_item_list', {
    item_list_id: params.listId,
    item_list_name: params.listName,
    items: params.products.map((product) => productToGAItem(product)),
  })
}

export function trackSelectItem(params: { listName: string; product: Partial<Product> }): void {
  trackEvent('select_item', {
    item_list_name: params.listName,
    items: [productToGAItem(params.product)],
  })
}

export function trackViewItem(product: Partial<Product>): void {
  const item = productToGAItem(product)
  trackEvent('view_item', {
    currency: 'BRL',
    ...(item.price !== undefined ? { value: item.price } : {}),
    items: [item],
  })
}

export function trackAddToCart(params: {
  product: Partial<Product>
  variant?: Partial<Variant> | number | null
  quantity?: number
}): void {
  const quantity = params.quantity ?? 1
  const item = productToGAItem(params.product, {
    variant: params.variant,
    quantity,
  })
  const value = item.price !== undefined ? Math.round(item.price * quantity * 100) / 100 : undefined

  trackEvent('add_to_cart', {
    currency: 'BRL',
    ...(value !== undefined ? { value } : {}),
    items: [item],
  })
}

export function trackRemoveFromCart(item: CartItem, quantityOverride?: number): void {
  const gaItem = cartItemToGAItem(item, quantityOverride)
  if (!gaItem) return
  const qty = gaItem.quantity ?? 1
  const value = gaItem.price !== undefined ? Math.round(gaItem.price * qty * 100) / 100 : undefined

  trackEvent('remove_from_cart', {
    currency: 'BRL',
    ...(value !== undefined ? { value } : {}),
    items: [gaItem],
  })
}

export function trackViewCart(params: {
  items?: CartItem[] | null
  subtotalInCentavos?: number | null
}): void {
  const gaItems = cartToGAItems(params.items)
  if (!gaItems.length) return
  const value = centavosToBRL(params.subtotalInCentavos)

  trackEvent('view_cart', {
    currency: 'BRL',
    ...(value !== undefined ? { value } : {}),
    items: gaItems,
  })
}

export function trackBeginCheckout(params: {
  items?: CartItem[] | null
  subtotalInCentavos?: number | null
}): void {
  const gaItems = cartToGAItems(params.items)
  if (!gaItems.length) return
  const value = centavosToBRL(params.subtotalInCentavos)

  trackEvent('begin_checkout', {
    currency: 'BRL',
    ...(value !== undefined ? { value } : {}),
    items: gaItems,
  })
}

/**
 * Registers a pending order request (awaiting Renato's approval, no payment yet).
 * Uses GA4's recommended `generate_lead` event; `purchase` is reserved for the
 * future server-side/MCP order confirmation endpoint.
 */
export function trackOrderRequested(params: {
  orderId: number | string
  items?: CartItem[] | null
  subtotalInCentavos?: number | null
}): void {
  const gaItems = cartToGAItems(params.items)
  const value = centavosToBRL(params.subtotalInCentavos)

  trackEvent('generate_lead', {
    currency: 'BRL',
    ...(value !== undefined ? { value } : {}),
    lead_type: 'order_request',
    order_id: String(params.orderId),
    ...(gaItems.length ? { items: gaItems } : {}),
  })
}

// --- Lead Generation & Direct Contact ---

export function trackContactFormSubmit(params: {
  formId?: string | number
  formName?: string
}): void {
  trackEvent('generate_lead', {
    lead_type: 'contact_form',
    ...(params.formId !== undefined ? { form_id: String(params.formId) } : {}),
    ...(params.formName ? { form_name: params.formName } : {}),
  })
}

export type ContactChannel = 'whatsapp' | 'phone' | 'email'
export type ContactPlacement =
  'home_cta' | 'contact_section' | 'footer' | 'checkout_confirmation' | 'product_detail'

export function trackContactClick(params: {
  channel: ContactChannel
  placement: ContactPlacement
  orderId?: number | string
}): void {
  trackEvent('contact_click', {
    channel: params.channel,
    placement: params.placement,
    ...(params.orderId !== undefined ? { order_id: String(params.orderId) } : {}),
  })
}

// --- Catalog Discovery ---

export function trackSearch(searchTerm: string): void {
  const trimmed = searchTerm.trim()
  if (!trimmed) return
  trackEvent('search', { search_term: trimmed })
}

export function trackFilterCatalog(params: {
  filterType: 'category' | 'sort'
  filterValue: string
}): void {
  trackEvent('filter_catalog', {
    filter_type: params.filterType,
    filter_value: params.filterValue,
  })
}

// --- Customer Account & Order Lookup ---

export function trackSignUp(method = 'email'): void {
  trackEvent('sign_up', { method })
}

export function trackLogin(method = 'email'): void {
  trackEvent('login', { method })
}

export function trackFindOrder(isAuthenticated: boolean): void {
  trackEvent('find_order', { is_authenticated: isAuthenticated })
}

// --- Online Auctions Funnel ---

export function trackAuctionApprovalRequested(params?: { lotSlug?: string }): void {
  trackEvent('auction_approval_requested', params?.lotSlug ? { lot_slug: params.lotSlug } : undefined)
}

export function trackPlaceBid(params: {
  auctionId: number | string
  productId: number | string
  productTitle?: string
  amountInCentavos: number
}): void {
  const value = centavosToBRL(params.amountInCentavos)
  trackEvent('place_bid', {
    auction_id: String(params.auctionId),
    item_id: String(params.productId),
    ...(params.productTitle ? { item_name: params.productTitle } : {}),
    currency: 'BRL',
    ...(value !== undefined ? { value } : {}),
  })
}
