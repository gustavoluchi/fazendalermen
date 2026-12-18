import type { Block, Field } from 'payload'

import {
  FixedToolbarFeature,
  HeadingFeature,
  InlineToolbarFeature,
  lexicalEditor,
} from '@payloadcms/richtext-lexical'

import { link } from '@/fields/link'

const columnFields: Field[] = [
  {
    name: 'size',
    label: 'Largura',
    type: 'select',
    defaultValue: 'oneThird',
    options: [
      {
        label: 'Um terço',
        value: 'oneThird',
      },
      {
        label: 'Metade',
        value: 'half',
      },
      {
        label: 'Dois terços',
        value: 'twoThirds',
      },
      {
        label: 'Largura total',
        value: 'full',
      },
    ],
  },
  {
    name: 'richText',
    type: 'richText',
    editor: lexicalEditor({
      features: ({ rootFeatures }) => {
        return [
          ...rootFeatures,
          HeadingFeature({ enabledHeadingSizes: ['h2', 'h3', 'h4'] }),
          FixedToolbarFeature(),
          InlineToolbarFeature(),
        ]
      },
    }),
    label: false,
  },
  {
    name: 'enableLink',
    label: 'Ativar link',
    type: 'checkbox',
  },
  link({
    overrides: {
      admin: {
        condition: (_: unknown, { enableLink }: { enableLink?: boolean }) => Boolean(enableLink),
      },
    },
  }),
]

export const Content: Block = {
  slug: 'content',
  labels: { singular: 'Conteúdo', plural: 'Conteúdos' },
  interfaceName: 'ContentBlock',
  fields: [
    {
      name: 'columns',
      label: 'Colunas',
      type: 'array',
      admin: {
        initCollapsed: true,
      },
      fields: columnFields,
    },
  ],
}
