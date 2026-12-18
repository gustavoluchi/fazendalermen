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
import type { Page, Product } from '@/payload-types'
import { getServerSideURL } from '@/utilities/getURL'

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
        },
        fields: [
          ...defaultCollection.fields.map((field) =>
            field.type === 'select' && field.name === 'status'
              ? {
                  ...field,
                  defaultValue: 'pending',

                  options: [
                    { label: 'Pendente de aprovação', value: 'pending' },
                    { label: 'Aprovado', value: 'processing' },
                    { label: 'Concluído', value: 'completed' },
                    { label: 'Cancelado', value: 'cancelled' },
                    { label: 'Reembolsado', value: 'refunded' },
                  ],
                }
              : field,
          ),
          { name: 'checkoutKey', type: 'text', unique: true, hidden: true },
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
