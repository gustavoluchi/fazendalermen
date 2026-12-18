import type { Block } from 'payload'

export const MediaBlock: Block = {
  slug: 'mediaBlock',
  labels: { singular: 'Bloco de mídia', plural: 'Blocos de mídia' },
  interfaceName: 'MediaBlock',
  fields: [
    {
      name: 'media',
      label: 'Mídia',
      type: 'upload',
      relationTo: 'media',
      required: true,
    },
  ],
}
