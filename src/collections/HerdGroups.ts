import type { CollectionConfig } from 'payload'

import { adminOnly } from '@/access/adminOnly'

export const HerdGroups: CollectionConfig = {
  slug: 'herdGroups',
  labels: {
    singular: 'Rebanho compartilhado',
    plural: 'Rebanhos compartilhados',
  },
  admin: {
    group: 'Loja',
    useAsTitle: 'name',
    defaultColumns: ['name', 'totalHeads', 'updatedAt'],
  },
  access: {
    create: adminOnly,
    delete: adminOnly,
    read: () => true,
    update: adminOnly,
  },
  fields: [
    {
      name: 'name',
      type: 'text',
      label: 'Nome do rebanho',
      required: true,
    },
    {
      name: 'totalHeads',
      type: 'number',
      label: 'Cabeças disponíveis',
      required: true,
      min: 0,
      defaultValue: 0,
    },
    {
      name: 'notes',
      type: 'textarea',
      label: 'Observações',
    },
  ],
}
