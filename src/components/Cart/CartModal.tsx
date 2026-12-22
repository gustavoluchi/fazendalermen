'use client'

import { useCart } from '@payloadcms/plugin-ecommerce/client/react'
import { ShoppingCart } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useMemo } from 'react'
import type { CartItem } from '@/components/Cart'
import { Price } from '@/components/Price'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { trackViewCart } from '@/lib/analytics'
import type { Product } from '@/payload-types'
import { DeleteItemButton } from './DeleteItemButton'
import { EditItemQuantityButton } from './EditItemQuantityButton'
import { OpenCartButton } from './OpenCart'

export function CartModal() {
  const { cart } = useCart()
  const pathname = usePathname()

  const totalQuantity = useMemo(() => {
    if (!cart?.items?.length) return undefined
    return cart.items.reduce((quantity, item) => (item.quantity || 0) + quantity, 0)
  }, [cart])

  return (
    <Sheet
      key={pathname}
      onOpenChange={(open) => {
        if (open && cart?.items?.length) {
          trackViewCart({
            items: cart.items,
            subtotalInCentavos: cart.subtotal,
          })
        }
      }}
    >
      <SheetTrigger asChild>
        <OpenCartButton quantity={totalQuantity} />
      </SheetTrigger>

      <SheetContent className="flex flex-col">
        <SheetHeader>
          <SheetTitle>Meu carrinho</SheetTitle>

          <SheetDescription>Confira os animais, lotes e quantidades.</SheetDescription>
        </SheetHeader>

        {!cart || cart?.items?.length === 0 ? (
          <div className="flex flex-col items-center gap-2 text-center">
            <ShoppingCart className="h-16" />
            <p className="text-center text-2xl font-bold">Seu carrinho está vazio.</p>
          </div>
        ) : (
          <div className="flex grow px-4">
            <div className="flex w-full flex-col justify-between">
              <ul className="grow overflow-auto py-4">
                {cart?.items?.map((item: CartItem) => {
                  const product = item.product
                  const variant = item.variant

                  if (typeof product !== 'object' || !item || !product || !product.slug) return null

                  const metaImage =
                    product.meta?.image && typeof product.meta?.image === 'object'
                      ? product.meta.image
                      : undefined

                  const firstGalleryImage =
                    typeof product.gallery?.[0]?.image === 'object'
                      ? product.gallery?.[0]?.image
                      : undefined

                  let image = firstGalleryImage || metaImage
                  let price = product.priceInBRL

                  const isVariant = Boolean(variant) && typeof variant === 'object'

                  if (isVariant) {
                    price = variant?.priceInBRL

                    const imageVariant = product.gallery?.find((item) => {
                      if (!item.variantOption) return false
                      const variantOptionID =
                        typeof item.variantOption === 'object'
                          ? item.variantOption.id
                          : item.variantOption

                      const hasMatch = variant?.options?.some((option) => {
                        if (typeof option === 'object') return option.id === variantOptionID
                        else return option === variantOptionID
                      })

                      return hasMatch
                    })

                    if (imageVariant && typeof imageVariant.image === 'object') {
                      image = imageVariant.image
                    }
                  }

                  return (
                    <li
                      className="flex w-full flex-col"
                      key={
                        item.id ??
                        `${product.id}-${typeof variant === 'object' ? variant?.id : (variant ?? 'default')}`
                      }
                    >
                      <div className="relative flex w-full flex-row justify-between px-1 py-4">
                        <div className="absolute z-40 -mt-2 ml-[55px]">
                          <DeleteItemButton item={item} />
                        </div>
                        <Link
                          className="z-30 flex flex-row space-x-4"
                          href={`/produtos/${(item.product as Product)?.slug}`}
                        >
                          <div className="border-border bg-muted relative size-16 cursor-pointer overflow-hidden rounded-md border">
                            {image?.url ? (
                              <Image
                                alt={image?.alt || product?.title || ''}
                                className="size-full object-cover"
                                height={94}
                                src={image.url}
                                width={94}
                              />
                            ) : null}
                          </div>

                          <div className="flex flex-1 flex-col text-base">
                            <span className="leading-tight">{product?.title}</span>
                            {isVariant && variant ? (
                              <p className="text-muted-foreground text-sm capitalize">
                                {variant.options
                                  ?.map((option) => {
                                    if (typeof option === 'object') return option.label
                                    return null
                                  })
                                  .join(', ')}
                              </p>
                            ) : null}
                          </div>
                        </Link>
                        <div className="flex h-16 flex-col justify-between">
                          {typeof price === 'number' && (
                            <Price
                              amount={price * (item.quantity ?? 1)}
                              className="flex justify-end space-y-2 text-right text-sm"
                            />
                          )}
                          <div className="ml-auto flex h-9 flex-row items-center rounded-lg border">
                            <EditItemQuantityButton item={item} type="minus" />
                            <p className="w-6 text-center">
                              <span className="w-full text-sm">{item.quantity}</span>
                            </p>
                            <EditItemQuantityButton item={item} type="plus" />
                          </div>
                        </div>
                      </div>
                    </li>
                  )
                })}
              </ul>

              <div className="px-4">
                <div className="text-muted-foreground py-4 text-sm">
                  {typeof cart?.subtotal === 'number' && (
                    <div className="border-border mb-3 flex items-center justify-between border-b py-1">
                      <p>Total</p>
                      <Price
                        amount={cart?.subtotal}
                        className="text-foreground text-right text-base"
                      />
                    </div>
                  )}

                  <p className="text-foreground mb-2">
                    A fazenda precisa aprovar o pedido. Na próxima etapa, você informa seu contato e
                    abre o WhatsApp para enviar a mensagem.
                  </p>
                  <p className="text-foreground mb-3">Frete por conta do comprador.</p>
                  <Button asChild>
                    <Link className="w-full" href="/finalizar-compra">
                      Solicitar pedido
                    </Link>
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}
