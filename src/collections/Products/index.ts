import { sql } from '@payloadcms/db-postgres'
import type { CollectionOverride } from '@payloadcms/plugin-ecommerce/types'
import {
  MetaDescriptionField,
  MetaImageField,
  MetaTitleField,
  OverviewField,
  PreviewField,
} from '@payloadcms/plugin-seo/fields'
import {
  FixedToolbarFeature,
  HeadingFeature,
  HorizontalRuleFeature,
  InlineToolbarFeature,
  lexicalEditor,
} from '@payloadcms/richtext-lexical'
import type { DefaultDocumentIDType, Where } from 'payload'
import { APIError, slugField } from 'payload'
import { adminOnlyFieldAccess } from '@/access/adminOnlyFieldAccess'
import { CallToAction } from '@/blocks/CallToAction/config'
import { Content } from '@/blocks/Content/config'
import { MediaBlock } from '@/blocks/MediaBlock/config'
import { relatedID, transactionSession } from '@/lib/auctions/transaction'
import { generatePreviewPath } from '@/utilities/generatePreviewPath'

export const ProductsCollection: CollectionOverride = ({ defaultCollection }) => ({
  ...defaultCollection,
  admin: {
    ...defaultCollection?.admin,
    group: 'Loja',
    defaultColumns: ['title', 'enableVariants', '_status', 'variants.variants'],
    livePreview: {
      url: ({ data, req }) =>
        generatePreviewPath({
          slug: data?.slug,
          collection: 'products',
          req,
        }),
    },
    preview: (data, { req }) =>
      generatePreviewPath({
        slug: data?.slug as string,
        collection: 'products',
        req,
      }),
    useAsTitle: 'title',
  },
  defaultPopulate: {
    ...defaultCollection?.defaultPopulate,
    title: true,
    auctionOnly: true,
    slug: true,
    variantOptions: true,
    variants: true,
    enableVariants: true,
    gallery: true,
    priceInBRL: true,
    inventory: true,
    availability: true,
    featured: true,
    negotiablePrice: true,
    soldAt: true,
    herdGroup: true,
    headCount: true,
    livestock: true,
    meta: true,
  },
  hooks: {
    ...defaultCollection?.hooks,
    beforeDelete: [
      ...(defaultCollection.hooks?.beforeDelete ?? []),
      async ({ id, req }) => {
        const db = await transactionSession(req.payload, req.transactionID)
        const { rows } = await db.execute(
          sql`SELECT auction_only FROM products WHERE id = ${id} FOR UPDATE`,
        )
        if (rows[0]?.auction_only)
          throw new APIError('O histórico do leilão precisa ser preservado.', 409)
        const { rows: history } = await db.execute(
          sql`SELECT id FROM auctions WHERE product_id = ${id} LIMIT 1`,
        )
        if (history.length) throw new APIError('O histórico do leilão precisa ser preservado.', 409)
      },
    ],
    beforeChange: [
      ...(defaultCollection?.hooks?.beforeChange ?? []),
      async ({ data, originalDoc, req }) => {
        if (!originalDoc?.id) return data
        const sensitiveFields = [
          'inventory',
          'availability',
          'enableVariants',
          'herdGroup',
          'headCount',
          '_status',
        ] as const
        const db = await transactionSession(req.payload, req.transactionID)
        const { rows } = await db.execute(
          sql`SELECT auction_only FROM products WHERE id = ${originalDoc.id} FOR UPDATE`,
        )
        if (!rows[0]?.auction_only) return data
        const auction = await req.payload.find({
          collection: 'auctions',
          where: { product: { equals: originalDoc.id }, status: { equals: 'scheduled' } },
          depth: 0,
          limit: 1,
          req,
        })
        if (!auction.docs.length) {
          if (data.auctionOnly === false) {
            const sold = await req.payload.find({
              collection: 'auctions',
              where: { product: { equals: originalDoc.id }, status: { equals: 'sold' } },
              sort: '-id',
              depth: 0,
              limit: 1,
              req,
            })
            const winningOrder = sold.docs[0]?.order
            if (winningOrder) {
              const order = await req.payload.findByID({
                collection: 'orders',
                id: relatedID(winningOrder),
                depth: 0,
                select: { status: true },
                disableErrors: true,
                req,
              })
              if (order && order.status !== 'cancelled' && order.status !== 'refunded') {
                throw new APIError(
                  'Cancele o pedido do leilão antes de retirar o lote do modo leilão.',
                  409,
                )
              }
            }
            return data
          }
          data.auctionOnly = true
          return data
        }
        if (data.auctionOnly === false) {
          throw new APIError(
            'Cancele o leilão antes de alterar a publicação ou o estoque do lote.',
            409,
          )
        }
        data.auctionOnly = true
        const current = await req.payload.findByID({
          collection: 'products',
          id: originalDoc.id,
          req,
          depth: 0,
          draft: false,
        })
        if (
          sensitiveFields.some((field) => {
            const previous = current[field]
            const incoming = data[field]
            const id = (value: unknown) =>
              value && typeof value === 'object' && 'id' in value ? value.id : (value ?? null)
            return incoming !== undefined && id(incoming) !== id(previous)
          })
        ) {
          throw new APIError(
            'Cancele o leilão antes de alterar a publicação ou o estoque do lote.',
            409,
          )
        }
        return data
      },
      ({ data, originalDoc }) => {
        if (data?.availability === 'sold' && !data?.soldAt && !originalDoc?.soldAt) {
          data.soldAt = new Date().toISOString()
        }
        return data
      },
    ],
  },
  fields: [
    {
      name: 'auctionOnly',
      type: 'checkbox',
      label: 'Venda por leilão',
      defaultValue: false,
      admin: {
        readOnly: false,
        description:
          'Marcado automaticamente em leilões. Só pode ser desmarcado quando não houver leilão ativo ou pedido vencedor em andamento.',
      },
      access: { create: () => false, update: adminOnlyFieldAccess },
    },
    { name: 'title', type: 'text', label: 'Título', required: true },
    {
      type: 'tabs',
      tabs: [
        {
          fields: [
            {
              name: 'description',
              type: 'richText',
              editor: lexicalEditor({
                features: ({ rootFeatures }) => {
                  return [
                    ...rootFeatures,
                    HeadingFeature({ enabledHeadingSizes: ['h1', 'h2', 'h3', 'h4'] }),
                    FixedToolbarFeature(),
                    InlineToolbarFeature(),
                    HorizontalRuleFeature(),
                  ]
                },
              }),
              label: false,
              required: false,
            },
            {
              name: 'gallery',
              type: 'array',
              label: 'Galeria',
              minRows: 1,
              fields: [
                {
                  name: 'image',
                  type: 'upload',
                  label: 'Imagem',
                  relationTo: 'media',
                  required: true,
                },
                {
                  name: 'variantOption',
                  type: 'relationship',
                  label: 'Opção de variante',
                  relationTo: 'variantOptions',
                  admin: {
                    condition: (data) => {
                      return data?.enableVariants === true && data?.variantTypes?.length > 0
                    },
                  },
                  filterOptions: ({ data }) => {
                    if (data?.enableVariants && data?.variantTypes?.length) {
                      const variantTypeIDs = data.variantTypes.map((item: unknown) => {
                        if (typeof item === 'object' && item !== null && 'id' in item && item.id) {
                          return item.id
                        }
                        return item
                      }) as DefaultDocumentIDType[]

                      if (variantTypeIDs.length === 0)
                        return {
                          variantType: {
                            in: [],
                          },
                        }

                      const query: Where = {
                        variantType: {
                          in: variantTypeIDs,
                        },
                      }

                      return query
                    }

                    return {
                      variantType: {
                        in: [],
                      },
                    }
                  },
                },
              ],
            },

            {
              name: 'layout',
              type: 'blocks',
              label: 'Layout',
              blocks: [CallToAction, Content, MediaBlock],
            },
          ],
          label: 'Conteúdo',
        },
        {
          fields: [
            ...defaultCollection.fields,
            {
              name: 'livestock',
              type: 'group',
              label: 'Dados Zootécnicos',
              fields: [
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'breed',
                      type: 'select',
                      label: 'Raça',
                      options: [
                        { label: 'Texel', value: 'texel' },
                        { label: 'Angus', value: 'angus' },
                        { label: 'Red Angus', value: 'red-angus' },
                        { label: 'Crioulo', value: 'crioulo' },
                      ],
                    },
                    {
                      name: 'affix',
                      type: 'select',
                      label: 'Afixo / Cabanha',
                      options: [
                        { label: 'REAL (Ovinos Texel)', value: 'REAL' },
                        { label: 'GILAR (Cavalo Crioulo)', value: 'GILAR' },
                        { label: 'Fazenda Lermen (Angus / Red Angus)', value: 'Fazenda Lermen' },
                      ],
                    },
                  ],
                },
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'animalCategory',
                      type: 'select',
                      label: 'Categoria',
                      options: [
                        { label: 'Cordeiro', value: 'cordeiro' },
                        { label: 'Carneiro Reprodutor', value: 'carneiro-reprodutor' },
                        { label: 'Borrega / Matriz Ovina', value: 'borrega-matriz' },
                        { label: 'Touro Reprodutor PO', value: 'touro-reprodutor' },
                        { label: 'Novilha / Matriz Bovina', value: 'novilha-matriz' },
                        { label: 'Terneiro / Lote Bovino', value: 'terneiro-lote' },
                      ],
                    },
                    {
                      name: 'registration',
                      type: 'text',
                      label: 'Registro (PO / RGB)',
                      admin: {
                        placeholder: 'Ex: ARCO PO, ABA PO',
                      },
                    },
                  ],
                },
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'tattoo',
                      type: 'text',
                      label: 'Tatuagem / Identificação',
                      admin: {
                        placeholder: 'Ex: REAL 412',
                      },
                    },
                    {
                      name: 'averageWeightKg',
                      type: 'number',
                      label: 'Peso Médio (kg)',
                    },
                    {
                      name: 'ageMonths',
                      type: 'number',
                      label: 'Idade (meses)',
                    },
                  ],
                },
                {
                  name: 'lineage',
                  type: 'text',
                  label: 'Linhagem / Genealogia',
                  admin: {
                    placeholder: 'Pai x Mãe ou linhagem de destaque',
                  },
                },
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'sex',
                      type: 'select',
                      label: 'Sexo',
                      options: [
                        { label: 'Macho', value: 'macho' },
                        { label: 'Fêmea', value: 'femea' },
                        { label: 'Lote misto', value: 'misto' },
                      ],
                    },
                    {
                      name: 'birthDate',
                      type: 'date',
                      label: 'Data de nascimento',
                    },
                    {
                      name: 'weighedAt',
                      type: 'date',
                      label: 'Data da pesagem',
                    },
                  ],
                },
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'sire',
                      type: 'text',
                      label: 'Pai',
                    },
                    {
                      name: 'dam',
                      type: 'text',
                      label: 'Mãe',
                    },
                  ],
                },
                {
                  name: 'pedigree',
                  type: 'textarea',
                  label: 'Pedigree / Observações genealógicas',
                },
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'pregnancyStatus',
                      type: 'select',
                      label: 'Situação de prenhez',
                      options: [
                        { label: 'Não aplicável', value: 'nao-aplicavel' },
                        { label: 'Prenhe', value: 'prenhe' },
                        { label: 'Vazia', value: 'vazia' },
                        { label: 'Exposta / Em cobertura', value: 'exposta' },
                      ],
                    },
                    {
                      name: 'reproductiveEvaluation',
                      type: 'text',
                      label: 'Avaliação reprodutiva',
                    },
                  ],
                },
                {
                  name: 'geneticEvaluation',
                  type: 'text',
                  label: 'Avaliações genéticas / DEPs',
                },
                {
                  name: 'trainingAchievements',
                  type: 'textarea',
                  label: 'Treinamento e conquistas',
                },
                {
                  name: 'registrationCertificates',
                  type: 'array',
                  label: 'Certificados de registro',
                  fields: [
                    {
                      name: 'label',
                      type: 'text',
                      label: 'Título do documento',
                      required: true,
                    },
                    {
                      name: 'file',
                      type: 'upload',
                      relationTo: 'media',
                      label: 'Arquivo',
                      required: true,
                    },
                  ],
                },
                {
                  name: 'videos',
                  type: 'array',
                  label: 'Vídeos dos animais',
                  fields: [
                    {
                      name: 'title',
                      type: 'text',
                      label: 'Título',
                    },
                    {
                      name: 'video',
                      type: 'upload',
                      relationTo: 'media',
                      label: 'Arquivo de vídeo',
                    },
                    {
                      name: 'externalUrl',
                      type: 'text',
                      label: 'URL externa do vídeo (YouTube/Vimeo)',
                    },
                  ],
                },
              ],
            },
            {
              name: 'relatedProducts',
              type: 'relationship',
              label: 'Produtos relacionados',
              filterOptions: ({ id }) => {
                if (id) {
                  return {
                    id: {
                      not_in: [id],
                    },
                  }
                }

                // ID comes back as undefined during seeding so we need to handle that case
                return {
                  id: {
                    exists: true,
                  },
                }
              },
              hasMany: true,
              relationTo: 'products',
            },
          ],
          label: 'Detalhes do produto',
        },
        {
          name: 'meta',
          label: 'SEO',
          fields: [
            OverviewField({
              titlePath: 'meta.title',
              descriptionPath: 'meta.description',
              imagePath: 'meta.image',
            }),
            MetaTitleField({
              hasGenerateFn: true,
            }),
            MetaImageField({
              relationTo: 'media',
            }),

            MetaDescriptionField({}),
            PreviewField({
              // if the `generateUrl` function is configured
              hasGenerateFn: true,

              // field paths to match the target field for data
              titlePath: 'meta.title',
              descriptionPath: 'meta.description',
            }),
          ],
        },
      ],
    },
    {
      name: 'availability',
      type: 'select',
      label: 'Disponibilidade',
      defaultValue: 'available',
      index: true,
      admin: {
        position: 'sidebar',
      },
      options: [
        { label: 'Disponível', value: 'available' },
        { label: 'Reservado', value: 'reserved' },
        { label: 'Vendido', value: 'sold' },
      ],
    },
    {
      name: 'featured',
      type: 'checkbox',
      label: 'Animal em destaque',
      defaultValue: false,
      index: true,
      admin: {
        position: 'sidebar',
      },
    },
    {
      name: 'negotiablePrice',
      type: 'checkbox',
      label: 'Preço negociável',
      defaultValue: false,
      admin: {
        position: 'sidebar',
      },
    },
    {
      name: 'soldAt',
      type: 'date',
      label: 'Data da venda',
      admin: {
        position: 'sidebar',
        condition: (data) => data?.availability === 'sold',
      },
    },
    {
      name: 'herdGroup',
      type: 'relationship',
      relationTo: 'herdGroups',
      label: 'Rebanho compartilhado',
      admin: {
        position: 'sidebar',
      },
    },
    {
      name: 'headCount',
      type: 'number',
      label: 'Cabeças por unidade',
      min: 1,
      defaultValue: 1,
      admin: {
        position: 'sidebar',
      },
    },
    {
      name: 'categories',
      type: 'relationship',
      label: 'Categorias',
      admin: {
        position: 'sidebar',
        sortOptions: 'title',
      },
      hasMany: true,
      relationTo: 'categories',
    },
    slugField(),
  ],
})
