'use client'

import { useCart } from '@payloadcms/plugin-ecommerce/client/react'
import Link from 'next/link'
import type React from 'react'
import { useEffect, useId, useRef, useState } from 'react'
import type { CartItem } from '@/components/Cart'
import { FormItem } from '@/components/forms/FormItem'
import { Media } from '@/components/Media'
import { Price } from '@/components/Price'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  getGAClientId,
  trackBeginCheckout,
  trackContactClick,
  trackOrderRequested,
} from '@/lib/analytics'
import { normalizeBuyerPhone, phoneError } from '@/lib/buyerPhone'
import { whatsappLink } from '@/lib/farmContact'
import { useAuth } from '@/providers/Auth'
import { useCartSecret } from '@/providers/CartAccess'

export const CheckoutPage: React.FC = () => {
  const fieldId = useId()
  const { user } = useAuth()
  const { cart, clearCart } = useCart()
  const getCartSecret = useCartSecret()
  const [error, setError] = useState<null | string>(null)
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [phoneTouched, setPhoneTouched] = useState(false)
  const invalidPhone = !user && Boolean(phone.trim()) && !normalizeBuyerPhone(phone)
  const [enteredName, setEnteredName] = useState<string>()
  const name = enteredName ?? user?.name ?? ''
  const [sending, setSending] = useState(false)
  const [result, setResult] = useState<{ id: number; link: string; url: string }>()
  const cartIsEmpty = !cart?.items?.length
  const trackedCheckoutCartId = useRef<number | string | null>(null)

  useEffect(() => {
    if (!cart?.id || !cart.items?.length) return
    if (trackedCheckoutCartId.current === cart.id) return
    trackedCheckoutCartId.current = cart.id
    trackBeginCheckout({
      items: cart.items,
      subtotalInCentavos: cart.subtotal,
    })
  }, [cart?.id, cart?.items, cart?.subtotal])

  async function submitOrder() {
    if (!cart || sending) return
    if (invalidPhone) {
      setPhoneTouched(true)
      return
    }
    setSending(true)
    setError(null)
    const tab = window.open('about:blank', '_blank')
    if (tab) {
      tab.opener = null
      tab.document.title = 'Registrando pedido…'
    }
    try {
      const response = await fetch('/api/request-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          email: user ? undefined : email.trim(),
          phone: user ? undefined : phone.trim(),
          cartID: cart.id,
          updatedAt: cart.updatedAt,
          amount: cart.subtotal,
          secret: getCartSecret(cart.id),
          gaClientId: getGAClientId(),
        }),
      })
      const data = await response.json()
      if (!response.ok) {
        tab?.close()
        setError(
          data.error ||
            'Não foi possível registrar o pedido. Confira seus dados e tente novamente.',
        )
        return
      }
      const url = whatsappLink(data.message)
      const params = new URLSearchParams()
      if (data.accessToken) {
        params.set('accessToken', data.accessToken)
        if (email.trim()) params.set('email', email.trim().toLowerCase())
      }
      const link = `/pedidos/${data.id}${data.accessToken ? `?${params}` : ''}`
      trackOrderRequested({
        orderId: data.id,
        items: cart.items,
        subtotalInCentavos: cart.subtotal,
      })
      setResult({ id: data.id, link, url })
      void clearCart().catch(() =>
        setError('Pedido registrado. Não foi possível limpar o carrinho.'),
      )
      if (tab && !tab.closed) tab.location.replace(url)
    } catch {
      tab?.close()
      setError('Não foi possível confirmar o envio. Consulte a fazenda antes de tentar novamente.')
    } finally {
      setSending(false)
    }
  }

  if (result)
    return (
      <section className="my-12 space-y-5">
        <h1 className="text-3xl">Pedido #{result.id} pendente de aprovação</h1>
        <p>
          Envie a mensagem no WhatsApp para combinar os detalhes com Renato. Nenhum pagamento foi
          realizado.
        </p>
        {!user && !email.trim() && (
          <p>Salve o link “Ver pedido” para acompanhar a aprovação sem e-mail.</p>
        )}
        <div className="flex flex-wrap gap-4">
          <Button asChild>
            <a
              href={result.url}
              onClick={() =>
                trackContactClick({
                  channel: 'whatsapp',
                  placement: 'checkout_confirmation',
                  orderId: result.id,
                })
              }
              rel="noopener noreferrer"
              target="_blank"
            >
              Abrir WhatsApp
            </a>
          </Button>
          <Button asChild variant="outline">
            <Link href={result.link}>Ver pedido</Link>
          </Button>
        </div>
        {error ? <p role="alert">{error}</p> : null}
      </section>
    )

  if (cartIsEmpty) {
    return (
      <div className="prose dark:prose-invert w-full items-center py-12">
        <h1>Solicitar pedido</h1>
        <p>Seu carrinho está vazio.</p>
        <Link href="/loja">Continuar comprando?</Link>
      </div>
    )
  }

  return (
    <div className="my-8 flex grow flex-col items-stretch justify-stretch gap-10 md:flex-row md:gap-6 lg:gap-8">
      <form
        className="flex basis-full flex-col gap-6 lg:basis-2/3"
        onSubmit={(event) => {
          event.preventDefault()
          void submitOrder()
        }}
      >
        <div className="space-y-2">
          <h1 className="text-3xl font-medium">Solicitar pedido</h1>
          <p>
            Seu pedido ficará pendente de aprovação. Ao continuar, o WhatsApp abre com a mensagem
            pronta para você enviar à fazenda.
          </p>
        </div>
        {user ? (
          <p>
            {user.email} ·{' '}
            <Link className="underline" href="/sair">
              Sair
            </Link>
          </p>
        ) : (
          <p>
            Continue como visitante ou{' '}
            <Link className="underline" href="/entrar">
              entre na sua conta
            </Link>
            .
          </p>
        )}
        <FormItem>
          <Label className="text-foreground" htmlFor={`${fieldId}-name`}>
            Nome
          </Label>
          <Input
            id={`${fieldId}-name`}
            name="name"
            autoComplete="name"
            value={name}
            onChange={(event) => setEnteredName(event.target.value)}
            maxLength={160}
            disabled={sending}
            required
          />
        </FormItem>
        {!user && (
          <fieldset className="space-y-4">
            <legend>Informe seu e-mail ou celular. Você também pode preencher os dois.</legend>
            <FormItem>
              <Label className="text-foreground" htmlFor={`${fieldId}-email`}>
                E-mail
              </Label>
              <Input
                id={`${fieldId}-email`}
                name="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                disabled={sending}
                required={!phone.trim()}
              />
            </FormItem>
            <FormItem>
              <Label className="text-foreground" htmlFor={`${fieldId}-phone`}>
                Celular com DDD
              </Label>
              <Input
                id={`${fieldId}-phone`}
                name="phone"
                type="tel"
                autoComplete="tel-national"
                placeholder="(51) 91234-5678"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                onBlur={() => {
                  setPhoneTouched(true)
                  setPhone(normalizeBuyerPhone(phone) ?? phone.trim())
                }}
                aria-invalid={phoneTouched && invalidPhone}
                aria-describedby={
                  phoneTouched && invalidPhone ? `${fieldId}-phone-error` : undefined
                }
                disabled={sending}
                required={!email.trim()}
              />
              {phoneTouched && invalidPhone ? (
                <p id={`${fieldId}-phone-error`} role="alert" className="text-destructive text-sm">
                  {phoneError}
                </p>
              ) : null}
            </FormItem>
          </fieldset>
        )}
        <p className="bg-accent rounded-lg p-4">
          <strong>O frete é por conta do comprador.</strong> O valor do transporte não está incluído
          no total do pedido.
        </p>
        <Button className="self-start" disabled={sending || !name.trim()} type="submit">
          {sending ? 'Registrando pedido…' : 'Solicitar pedido e abrir WhatsApp'}
        </Button>
        {error ? <p role="alert">{error}</p> : null}
      </form>

      {!cartIsEmpty && (
        <div className="bg-primary/5 flex basis-full flex-col gap-8 rounded-lg border-none p-8 lg:basis-1/3 lg:pl-8">
          <h2 className="text-3xl font-medium">Seu carrinho</h2>
          {cart?.items?.map((item: CartItem) => {
            if (typeof item.product === 'object' && item.product) {
              const {
                product,
                product: { meta, title, gallery },
                quantity,
                variant,
              } = item

              if (!quantity) return null

              let image = gallery?.[0]?.image || meta?.image
              let price = product?.priceInBRL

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

                if (imageVariant && typeof imageVariant.image !== 'string') {
                  image = imageVariant.image
                }
              }

              return (
                <div
                  className="flex items-start gap-4"
                  key={
                    item.id ??
                    `${product.id}-${typeof variant === 'object' ? variant?.id : (variant ?? 'default')}`
                  }
                >
                  <div className="flex size-20 items-stretch justify-stretch rounded-lg border p-2">
                    <div className="relative size-full">
                      {image && typeof image !== 'string' ? (
                        <Media className="" fill imgClassName="rounded-lg" resource={image} />
                      ) : null}
                    </div>
                  </div>
                  <div className="flex grow items-center justify-between">
                    <div className="flex flex-col gap-1">
                      <p className="text-lg font-medium">{title}</p>
                      {variant && typeof variant === 'object' ? (
                        <p className="text-primary/50 font-mono text-sm tracking-widest">
                          {variant.options
                            ?.map((option) => {
                              if (typeof option === 'object') return option.label
                              return null
                            })
                            .join(', ')}
                        </p>
                      ) : null}
                      <div>
                        {'x'}
                        {quantity}
                      </div>
                    </div>

                    {typeof price === 'number' && <Price amount={price * quantity} />}
                  </div>
                </div>
              )
            }
            return null
          })}
          <hr />
          <div className="flex items-center justify-between gap-2">
            <span className="uppercase">Total</span>{' '}
            <Price className="text-3xl font-medium" amount={cart.subtotal || 0} />
          </div>
        </div>
      )}
    </div>
  )
}
