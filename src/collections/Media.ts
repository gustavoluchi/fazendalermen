import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  FixedToolbarFeature,
  InlineToolbarFeature,
  lexicalEditor,
} from '@payloadcms/richtext-lexical'
import { APIError, type CollectionConfig } from 'payload'

import { adminOnly } from '@/access/adminOnly'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

export const ALLOWED_MEDIA_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/gif',
  'video/mp4',
  'video/webm',
  'application/pdf',
] as const

const MAX_DEFAULT_FILE_BYTES = 15 * 1024 * 1024 // 15 MiB
const MAX_VIDEO_FILE_BYTES = 50 * 1024 * 1024 // 50 MiB

export const Media: CollectionConfig = {
  admin: {
    group: 'Conteúdo',
  },
  labels: {
    singular: 'Mídia',
    plural: 'Mídias',
  },
  slug: 'media',
  access: {
    create: adminOnly,
    delete: adminOnly,
    read: () => true,
    update: adminOnly,
  },
  hooks: {
    beforeValidate: [
      ({ req }) => {
        const file = req.file
        if (!file) return

        const maxBytes = file.mimetype?.startsWith('video/')
          ? MAX_VIDEO_FILE_BYTES
          : MAX_DEFAULT_FILE_BYTES

        if (typeof file.size === 'number' && file.size > maxBytes) {
          const maxMb = Math.round(maxBytes / (1024 * 1024))
          throw new APIError(
            `Arquivo excede o limite máximo permitido de ${maxMb} MB.`,
            400,
          )
        }
      },
    ],
  },
  fields: [
    {
      name: 'alt',
      type: 'text',
      label: 'Texto alternativo',
      required: true,
    },
    {
      name: 'caption',
      type: 'richText',
      label: 'Legenda',
      editor: lexicalEditor({
        features: ({ rootFeatures }) => {
          return [...rootFeatures, FixedToolbarFeature(), InlineToolbarFeature()]
        },
      }),
    },
  ],
  upload: {
    staticDir: path.resolve(dirname, '../../public/media'),
    mimeTypes: [...ALLOWED_MEDIA_MIME_TYPES],
  },
}
