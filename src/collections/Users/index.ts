import { betterAuthStrategy } from '@delmaredigital/payload-better-auth'
import type { CollectionConfig } from 'payload'

import { adminOnly } from '@/access/adminOnly'
import { adminOnlyFieldAccess } from '@/access/adminOnlyFieldAccess'
import { adminOrSelf } from '@/access/adminOrSelf'
import { checkRole } from '@/access/utilities'

export const Users: CollectionConfig = {
  slug: 'users',
  access: {
    admin: ({ req: { user } }) => checkRole(['admin'], user),
    create: adminOnly,
    delete: adminOnly,
    read: adminOrSelf,
    unlock: adminOnly,
    update: adminOrSelf,
  },
  admin: {
    group: 'Usuários',
    defaultColumns: ['name', 'email', 'roles'],
    useAsTitle: 'name',
  },
  labels: {
    singular: 'Usuário',
    plural: 'Usuários',
  },
  auth: {
    disableLocalStrategy: true,
    strategies: [betterAuthStrategy()],
  },
  hooks: {
    beforeChange: [
      ({ data, originalDoc }) => {
        if (originalDoc && data.email && data.email !== originalDoc.email)
          data.emailVerified = false
        return data
      },
    ],
  },
  fields: [
    {
      name: 'email',
      type: 'email',
      label: 'E-mail',
      required: true,
      unique: true,
    },
    {
      name: 'emailVerified',
      access: { create: () => false, update: () => false },
      admin: { readOnly: true },
      type: 'checkbox',
      label: 'E-mail verificado',
      defaultValue: false,
    },
    {
      name: 'name',
      type: 'text',
      label: 'Nome',
    },
    {
      name: 'image',
      type: 'text',
      label: 'Foto',
    },
    {
      name: 'roles',
      type: 'select',
      label: 'Perfis',
      access: {
        create: adminOnlyFieldAccess,
        read: adminOnlyFieldAccess,
        update: adminOnlyFieldAccess,
      },
      defaultValue: ['customer'],
      hasMany: true,
      options: [
        {
          label: 'Administrador',
          value: 'admin',
        },
        {
          label: 'Cliente',
          value: 'customer',
        },
      ],
    },
    {
      name: 'orders',
      type: 'join',
      label: 'Pedidos',
      collection: 'orders',
      on: 'customer',
      admin: {
        allowCreate: false,
        defaultColumns: ['id', 'createdAt', 'total', 'currency', 'items'],
      },
    },
    {
      name: 'cart',
      type: 'join',
      label: 'Carrinho',
      collection: 'carts',
      on: 'customer',
      admin: {
        allowCreate: false,
        defaultColumns: ['id', 'createdAt', 'total', 'currency', 'items'],
      },
    },
    {
      name: 'addresses',
      type: 'join',
      label: 'Endereços',
      collection: 'addresses',
      on: 'customer',
      admin: {
        allowCreate: false,
        defaultColumns: ['id'],
      },
    },
  ],
}
