import { requestOrder } from './endpoints/requestOrder'
import { postgresAdapter } from '@payloadcms/db-postgres'
import { nodemailerAdapter } from '@payloadcms/email-nodemailer'
import { pt } from '@payloadcms/translations/languages/pt'
import {
  BoldFeature,
  EXPERIMENTAL_TableFeature,
  IndentFeature,
  ItalicFeature,
  LinkFeature,
  OrderedListFeature,
  UnderlineFeature,
  UnorderedListFeature,
  lexicalEditor,
} from '@payloadcms/richtext-lexical'
import path from 'node:path'
import { buildConfig } from 'payload'
import sharp from 'sharp'
import { fileURLToPath } from 'node:url'
import { betterAuth } from 'better-auth'
import {
  betterAuthCollections,
  createBetterAuthPlugin,
  payloadAdapter,
} from '@delmaredigital/payload-better-auth'

import { Categories } from '@/collections/Categories'
import { Media } from '@/collections/Media'
import { Pages } from '@/collections/Pages'
import { Users } from '@/collections/Users'
import { Footer } from '@/globals/Footer'
import { Header } from '@/globals/Header'
import {
  betterAuthOptions,
  buildBetterAuthOptions,
  getAuthBaseURL,
} from '@/lib/auth/options'
import { createPayloadLogger } from '@/utilities/logger'
import { plugins } from './plugins'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

export default buildConfig({
  admin: {
    components: {
      // The `BeforeLogin` component renders a message that you see while logging into your admin panel.
      // Feel free to delete this at any time. Simply remove the line below and the import `BeforeLogin` statement on line 15.
      beforeLogin: ['@/components/BeforeLogin#BeforeLogin'],
      // The `BeforeDashboard` component renders the 'welcome' block that you see after logging into your admin panel.
      // Feel free to delete this at any time. Simply remove the line below and the import `BeforeDashboard` statement on line 15.
      beforeDashboard: ['@/components/BeforeDashboard#BeforeDashboard'],
    },
    user: Users.slug,
  },
  collections: [Users, Pages, Categories, Media],
  db: postgresAdapter({
    pool: {
      connectionString: process.env.DATABASE_URL || '',
    },
  }),
  editor: lexicalEditor({
    features: () => {
      return [
        UnderlineFeature(),
        BoldFeature(),
        ItalicFeature(),
        OrderedListFeature(),
        UnorderedListFeature(),
        LinkFeature({
          enabledCollections: ['pages'],
          fields: ({ defaultFields }) => {
            const defaultFieldsWithoutUrl = defaultFields.filter((field) => {
              if ('name' in field && field.name === 'url') return false
              return true
            })

            return [
              ...defaultFieldsWithoutUrl,
              {
                name: 'url',
                type: 'text',
                admin: {
                  condition: ({ linkType }) => linkType !== 'internal',
                },
                label: ({ t }) => t('fields:enterURL'),
                required: true,
              },
            ]
          },
        }),
        IndentFeature(),
        EXPERIMENTAL_TableFeature(),
      ]
    },
  }),
  email: nodemailerAdapter({
    defaultFromAddress: 'contato@fazendalermen.com.br',
    defaultFromName: 'Fazenda Lermen',
    skipVerify: !process.env.SMTP_HOST,
    transportOptions: process.env.SMTP_HOST
      ? {
          host: process.env.SMTP_HOST,
          port: Number(process.env.SMTP_PORT) || 587,
          auth: {
            user: process.env.SMTP_USER,
            pass: process.env.SMTP_PASS,
          },
        }
      : {
          host: '127.0.0.1',
          port: 1025,
        },
  }),
  endpoints: [requestOrder],
  globals: [Header, Footer],
  i18n: {
    fallbackLanguage: 'pt',
    supportedLanguages: { pt },
  },
  logger: createPayloadLogger(),
  loggingLevels: {
    AuthenticationError: 'warn',
    Forbidden: 'warn',
    NotFound: 'info',
    ValidationError: 'warn',
  },
  plugins: [
    betterAuthCollections({
      betterAuthOptions,
      skipCollections: ['user'],
      roleField: 'roles',
      firstUserAdmin: {
        adminRole: 'admin',
        defaultRole: 'customer',
      },
    }),
    createBetterAuthPlugin({
      createAuth: (payload) => {
        const baseURL = getAuthBaseURL()
        return betterAuth({
          ...buildBetterAuthOptions(payload),
          database: payloadAdapter({ payloadClient: payload }),
          advanced: { database: { generateId: 'serial' } },
          baseURL,
          secret: process.env.BETTER_AUTH_SECRET || process.env.PAYLOAD_SECRET || '',
          trustedOrigins: [baseURL],
        })
      },
      admin: {
        betterAuthOptions,
        enableManagementUI: true,
        login: {
          title: 'Fazenda Lermen — Administração',
          requiredRole: 'admin',
          enablePasskey: true,
          enableForgotPassword: true,
          enableSignUp: false,
          resetPasswordUrl: '/redefinir-senha',
        },
      },
    }),
    ...plugins,
  ],
  secret: process.env.PAYLOAD_SECRET || '',
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  sharp,
})
