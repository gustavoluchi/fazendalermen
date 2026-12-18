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
import { slugField } from 'payload'
import { CallToAction } from '@/blocks/CallToAction/config'
import { Content } from '@/blocks/Content/config'
import { MediaBlock } from '@/blocks/MediaBlock/config'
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
    slug: true,
    variantOptions: true,
    variants: true,
    enableVariants: true,
    gallery: true,
    priceInBRL: true,
    inventory: true,
    meta: true,
  },
  fields: [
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
