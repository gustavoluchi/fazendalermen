'use client'

import { MessageCircle } from 'lucide-react'
import { useSearchParams } from 'next/navigation'

import { Button } from '@/components/ui/button'
import { trackContactClick } from '@/lib/analytics'
import { whatsappLink } from '@/lib/farmContact'
import { getOffers, pricedVariants } from '@/lib/offers'
import { productInquiryMessage } from '@/lib/productInquiry'
import type { Product } from '@/payload-types'

export function ProductWhatsAppButton({ product }: { product: Product }) {
  const searchParams = useSearchParams()
  const selectedVariant = pricedVariants(product).find(
    (v) => String(v.id) === searchParams.get('variant'),
  )

  const variantLabel =
    selectedVariant?.options
      ?.map((option) => (typeof option === 'object' ? option.label : null))
      .filter(Boolean)
      .join(', ') || selectedVariant?.title

  const priceInBRL = product.auctionOnly
    ? undefined
    : (selectedVariant?.priceInBRL ?? getOffers(product).low ?? product.priceInBRL)

  const href = whatsappLink(
    productInquiryMessage({
      title: product.auctionOnly ? `${product.title} (leilão online)` : product.title,
      tattoo: product.livestock?.tattoo,
      variantLabel,
      priceInBRL,
    }),
  )

  return (
    <Button asChild variant="default">
      <a
        href={href}
        onClick={() =>
          trackContactClick({
            channel: 'whatsapp',
            placement: 'product_detail',
          })
        }
        rel="noopener noreferrer"
        target="_blank"
      >
        <MessageCircle className="size-4" aria-hidden="true" />
        Falar no WhatsApp
      </a>
    </Button>
  )
}
