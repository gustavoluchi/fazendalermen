import type { Block } from 'payload'

export const Carousel: Block = {
  slug: 'carousel',
  fields: [
    {
      name: 'populateBy',
      label: 'Origem dos itens',
      type: 'select',
      defaultValue: 'collection',
      options: [
        {
          label: 'Coleção',
          value: 'collection',
        },
        {
          label: 'Seleção manual',
          value: 'selection',
        },
      ],
    },
    {
      name: 'relationTo',
      type: 'select',
      admin: {
        condition: (_, siblingData) => siblingData.populateBy === 'collection',
      },
      defaultValue: 'products',
      label: 'Coleções a exibir',
      options: [
        {
          label: 'Produtos',
          value: 'products',
        },
      ],
    },
    {
      name: 'categories',
      type: 'relationship',
      admin: {
        condition: (_, siblingData) => siblingData.populateBy === 'collection',
      },
      hasMany: true,
      label: 'Categorias a exibir',
      relationTo: 'categories',
    },
    {
      name: 'limit',
      type: 'number',
      admin: {
        condition: (_, siblingData) => siblingData.populateBy === 'collection',
        step: 1,
      },
      defaultValue: 10,
      label: 'Limite',
    },
    {
      name: 'selectedDocs',
      type: 'relationship',
      admin: {
        condition: (_, siblingData) => siblingData.populateBy === 'selection',
      },
      hasMany: true,
      label: 'Seleção',
      relationTo: ['products'],
    },
    {
      name: 'populatedDocs',
      type: 'relationship',
      admin: {
        condition: (_, siblingData) => siblingData.populateBy === 'collection',
        description: 'Este campo é preenchido automaticamente após a leitura.',
        disabled: true,
      },
      hasMany: true,
      label: 'Documentos carregados',
      relationTo: ['products'],
    },
    {
      name: 'populatedDocsTotal',
      type: 'number',
      admin: {
        condition: (_, siblingData) => siblingData.populateBy === 'collection',
        description: 'Este campo é preenchido automaticamente após a leitura.',
        disabled: true,
        step: 1,
      },
      label: 'Total de documentos carregados',
    },
  ],
  interfaceName: 'CarouselBlock',
  labels: {
    plural: 'Carrosséis',
    singular: 'Carrossel',
  },
}
