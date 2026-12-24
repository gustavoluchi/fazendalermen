import { ecommercePlugin } from '@payloadcms/plugin-ecommerce'
import { stripeAdapter } from '@payloadcms/plugin-ecommerce/payments/stripe'
import { formBuilderPlugin } from '@payloadcms/plugin-form-builder'
import { seoPlugin } from '@payloadcms/plugin-seo'
import type { GenerateTitle, GenerateURL } from '@payloadcms/plugin-seo/types'
import { FixedToolbarFeature, HeadingFeature, lexicalEditor } from '@payloadcms/richtext-lexical'
import { APIError, type Plugin } from 'payload'
import { adminOnlyFieldAccess } from '@/access/adminOnlyFieldAccess'
import { adminOrPublishedStatus } from '@/access/adminOrPublishedStatus'
import { customerOnlyFieldAccess } from '@/access/customerOnlyFieldAccess'
import { isAdmin } from '@/access/isAdmin'
import { isDocumentOwner } from '@/access/isDocumentOwner'
import { ProductsCollection } from '@/collections/Products'
import { currenciesConfig } from '@/lib/currencies'
import { sendServerPurchase } from '@/lib/ga4MeasurementProtocol'
import { markOrderItemsSold, restoreOrderItems } from '@/lib/inventoryReservation'
import { sendOrderStatusChangedEmail } from '@/lib/orderNotifications'
import { ORDER_STATUS_OPTIONS } from '@/lib/orderStatus'
import {
  checkSharedRateLimit,
  createRateLimiter,
  getClientIpFromHeaders,
  parsePositiveInt,
} from '@/lib/rateLimit'
import type { Page, Product } from '@/payload-types'
import { getServerSideURL } from '@/utilities/getURL'

const formRateLimiter = createRateLimiter()

const generateTitle: GenerateTitle<Product | Page> = ({ doc }) => {
  return doc?.title
    ? `${doc.title} | Fazenda Lermen`
    : 'Fazenda Lermen — Genética Angus, Texel REAL & Crioulo GILAR'
}

const generateURL: GenerateURL<Product | Page> = ({ doc, collectionConfig }) => {
  const url = getServerSideURL()

  if (!doc?.slug) return url
  if (collectionConfig?.slug === 'products') return `${url}/produtos/${doc.slug}`
  return doc.slug === 'home' ? url : `${url}/${doc.slug}`
}

export const plugins: Plugin[] = [
  seoPlugin({
    generateTitle,
    generateURL,
  }),
  formBuilderPlugin({
    fields: {
      payment: false,
    },
    formSubmissionOverrides: {
      access: {
        delete: isAdmin,
        read: isAdmin,
        update: isAdmin,
      },
      admin: {
        group: 'Conteúdo',
      },
      hooks: {
        beforeValidate: [
          async ({ data, req }) => {
            if (req.headers && process.env.DISABLE_FORM_RATE_LIMIT !== 'true') {
              const defaultMax = process.env.NODE_ENV === 'production' ? 10 : 100
              const maxRequests = parsePositiveInt(process.env.FORM_RATE_LIMIT_MAX, defaultMax)
              const windowMs = parsePositiveInt(process.env.FORM_RATE_LIMIT_WINDOW_MS, 60_000)
              const ip = getClientIpFromHeaders(req.headers)
              const rate = await checkSharedRateLimit(
                req.payload,
                formRateLimiter,
                `form:${ip}`,
                maxRequests,
                windowMs,
              )
              if (!rate.allowed) {
                throw new APIError('Muitas mensagens enviadas. Aguarde um instante.', 429)
              }
            }

            if (Array.isArray(data?.submissionData)) {
              const honeypot = data.submissionData.find(
                (entry: { field?: unknown; value?: unknown }) => entry?.field === 'website',
              )
              if (
                honeypot &&
                typeof honeypot.value === 'string' &&
                honeypot.value.trim().length > 0
              ) {
                throw new APIError('Envio bloqueado.', 400)
              }

              data.submissionData = data.submissionData.filter(
                (entry: { field?: unknown }) => entry?.field !== 'website',
              )
            }

            return data
          },
        ],
      },
      labels: {
        singular: 'Envio de formulário',
        plural: 'Envios de formulário',
      },
    },
    formOverrides: {
      access: {
        delete: isAdmin,
        read: isAdmin,
        update: isAdmin,
        create: isAdmin,
      },
      admin: {
        group: 'Conteúdo',
      },
      labels: {
        singular: 'Formulário',
        plural: 'Formulários',
      },
      fields: ({ defaultFields }) => {
        return defaultFields.map((field) => {
          if ('name' in field && field.name === 'confirmationMessage') {
            return {
              ...field,
              editor: lexicalEditor({
                features: ({ rootFeatures }) => {
                  return [
                    ...rootFeatures,
                    FixedToolbarFeature(),
                    HeadingFeature({ enabledHeadingSizes: ['h1', 'h2', 'h3', 'h4'] }),
                  ]
                },
              }),
            }
          }
          return field
        })
      },
    },
  }),
  ecommercePlugin({
    currencies: currenciesConfig,
    access: {
      adminOnlyFieldAccess,
      adminOrPublishedStatus,
      customerOnlyFieldAccess,
      isAdmin,
      isDocumentOwner,
    },
    customers: {
      slug: 'users',
    },
    orders: {
      ordersCollectionOverride: ({ defaultCollection }) => ({
        ...defaultCollection,
        admin: {
          ...defaultCollection.admin,
          group: 'Loja',
        },
        hooks: {
          ...defaultCollection.hooks,
          beforeChange: [
            ...(defaultCollection.hooks?.beforeChange ?? []),
            ({ data, originalDoc }) => {
              if (
                originalDoc?.status === 'pending' &&
                data.status !== undefined &&
                !['pending', 'processing', 'cancelled'].includes(data.status)
              ) {
                throw new APIError('Aprove ou cancele o pedido pendente antes de continuar.', 400)
              }
              return data
            },
          ],
          afterChange: [
            ...(defaultCollection.hooks?.afterChange ?? []),
            async ({ doc, previousDoc, operation, req }) => {
              if (operation !== 'update') return doc
              if (req.context?.skipOrderSideEffects) return doc
              if (previousDoc?.status === doc.status) return doc

              if (
                (doc.status === 'cancelled' || doc.status === 'refunded') &&
                doc.stockDeducted &&
                Array.isArray(doc.items)
              ) {
                await restoreOrderItems(req.payload, req, doc.items)
                await req.payload.update({
                  collection: 'orders',
                  id: doc.id,
                  data: { stockDeducted: false },
                  context: { skipOrderSideEffects: true },
                  overrideAccess: true,
                  req,
                })
              }

              if (doc.status === 'completed' && Array.isArray(doc.items)) {
                await markOrderItemsSold(req.payload, req, doc.items)
              }

              if (doc.status === 'completed' && !doc.gaPurchaseSent) {
                void sendServerPurchase(req.payload, doc)
              }

              await sendOrderStatusChangedEmail(req.payload, doc, previousDoc?.status, req)
              return doc
            },
          ],
        },
        fields: [
          ...defaultCollection.fields.map((field) =>
            field.type === 'select' && field.name === 'status'
              ? {
                  ...field,
                  defaultValue: 'pending',
                  options: ORDER_STATUS_OPTIONS,
                }
              : field,
          ),
          { name: 'checkoutKey', type: 'text', unique: true, hidden: true },
          { name: 'gaClientId', type: 'text', hidden: true },
          { name: 'gaPurchaseSent', type: 'checkbox', defaultValue: false, hidden: true },
          {
            name: 'buyerName',
            type: 'text',
            label: 'Nome do comprador',
            admin: { position: 'sidebar' },
          },
          {
            name: 'buyerPhone',
            type: 'text',
            label: 'Celular do comprador',
            admin: { position: 'sidebar' },
          },
          {
            name: 'depositAmount',
            type: 'number',
            label: 'Valor do sinal (centavos)',
            min: 0,
            admin: { position: 'sidebar' },
          },
          {
            name: 'depositPaid',
            type: 'checkbox',
            label: 'Sinal pago',
            defaultValue: false,
            admin: { position: 'sidebar' },
          },
          {
            name: 'reservationExpiresAt',
            type: 'date',
            label: 'Expiração da reserva',
            admin: { position: 'sidebar' },
          },
          {
            name: 'negotiatedAmount',
            type: 'number',
            label: 'Valor negociado (centavos)',
            min: 0,
            admin: { position: 'sidebar' },
          },
          {
            name: 'freightQuoteAmount',
            type: 'number',
            label: 'Cotação de frete (centavos)',
            min: 0,
            admin: { position: 'sidebar' },
          },
          {
            name: 'freightNotes',
            type: 'textarea',
            label: 'Observações de transporte',
          },
          {
            name: 'stockDeducted',
            type: 'checkbox',
            label: 'Estoque reservado',
            defaultValue: false,
            admin: { position: 'sidebar', readOnly: true },
          },
          {
            name: 'accessToken',
            type: 'text',
            unique: true,
            index: true,
            admin: {
              position: 'sidebar',
              readOnly: true,
            },
            hooks: {
              beforeValidate: [
                ({ value, operation }) => {
                  if (operation === 'create' || !value) {
                    return crypto.randomUUID()
                  }
                  return value
                },
              ],
            },
          },
        ],
      }),
    },
    payments: {
      paymentMethods: [
        stripeAdapter({
          secretKey: process.env.STRIPE_SECRET_KEY ?? '',
          publishableKey: process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? '',
          webhookSecret: process.env.STRIPE_WEBHOOKS_SIGNING_SECRET ?? '',
        }),
      ],
    },
    carts: {
      cartsCollectionOverride: ({ defaultCollection }) => ({
        ...defaultCollection,
        hooks: {
          ...defaultCollection.hooks,
          beforeChange: [
            ...(defaultCollection.hooks?.beforeChange ?? []),
            async ({ data, originalDoc, req }) => {
              if (!Array.isArray(data.items)) return data
              const productID = (ref: number | { id: number } | null | undefined) =>
                typeof ref === 'object' ? ref?.id : ref
              const previous = new Map<number, number>(
                (originalDoc?.items ?? []).map(
                  (item: { product?: number | { id: number }; quantity?: number }) => [
                    productID(item.product) ?? 0,
                    item.quantity ?? 0,
                  ],
                ),
              )
              const added = data.items.flatMap((item) => {
                const id = productID(item.product)
                return id && (item.quantity ?? 0) > (previous.get(id) ?? 0) ? [id] : []
              })
              if (added.length) {
                const auctions = await req.payload.find({
                  collection: 'products',
                  req,
                  depth: 0,
                  limit: 1,
                  where: { id: { in: added }, auctionOnly: { equals: true } },
                })
                if (auctions.docs.length)
                  throw new APIError('Itens em leilão não podem ser adicionados ao carrinho.', 409)
              }
              return data
            },
          ],
        },
        admin: {
          ...defaultCollection.admin,
          group: 'Loja',
        },
      }),
    },
    addresses: {
      addressesCollectionOverride: ({ defaultCollection }) => ({
        ...defaultCollection,
        admin: {
          ...defaultCollection.admin,
          group: 'Loja',
        },
      }),
    },
    transactions: {
      transactionsCollectionOverride: ({ defaultCollection }) => ({
        ...defaultCollection,
        admin: {
          ...defaultCollection.admin,
          group: 'Loja',
        },
      }),
    },
    products: {
      productsCollectionOverride: ProductsCollection,
      variants: {
        variantsCollectionOverride: ({ defaultCollection }) => ({
          ...defaultCollection,
          admin: {
            ...defaultCollection.admin,
            group: 'Loja',
          },
          fields: [
            ...defaultCollection.fields,
            {
              name: 'headCount',
              type: 'number',
              label: 'Cabeças por lote',
              min: 1,
              defaultValue: 1,
              admin: {
                position: 'sidebar',
              },
            },
          ],
        }),
      },
    },
  }),
  // Keep historical Stripe transaction fields, but prevent online payment before approval.
  (config) => {
    if (Array.isArray(config.endpoints)) {
      config.endpoints = config.endpoints.filter(
        ({ path }) => !path.startsWith('/payments/stripe/'),
      )
    }
    return config
  },
]
