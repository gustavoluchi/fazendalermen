import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  betterAuthCollections,
  createBetterAuthPlugin,
  payloadAdapter,
} from '@delmaredigital/payload-better-auth'
import { postgresAdapter } from '@payloadcms/db-postgres'
import {
  BoldFeature,
  EXPERIMENTAL_TableFeature,
  IndentFeature,
  ItalicFeature,
  LinkFeature,
  lexicalEditor,
  OrderedListFeature,
  UnderlineFeature,
  UnorderedListFeature,
} from '@payloadcms/richtext-lexical'
import { pt } from '@payloadcms/translations/languages/pt'
import { betterAuth } from 'better-auth'
import { buildConfig } from 'payload'
import sharp from 'sharp'
import { AuctionApprovals, AuctionBids, AuctionNotifications, Auctions } from '@/collections/Auctions'
import { Categories } from '@/collections/Categories'
import { HerdGroups } from '@/collections/HerdGroups'
import { Media } from '@/collections/Media'
import { Pages } from '@/collections/Pages'
import { Users } from '@/collections/Users'
import { Footer } from '@/globals/Footer'
import { Header } from '@/globals/Header'
import { betterAuthOptions, buildBetterAuthOptions, getAuthBaseURL } from '@/lib/auth/options'
import { brandIcons } from '@/lib/brandIcons'
import { createEmailAdapter } from '@/lib/emailAdapter'
import { isFirstUserAdminAllowed } from '@/lib/security'
import { createPayloadLogger } from '@/utilities/logger'
import {
  auctionStatus,
  auctionWrite,
  processAuctionNotificationsEndpoint,
  retryAuctionNotificationsEndpoint,
  settleDueAuctionsEndpoint,
} from './endpoints/auction'
import { expireReservations } from './endpoints/expireReservations'
import { requestOrder } from './endpoints/requestOrder'
import { plugins } from './plugins'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

const betterAuthCollectionLabels: Record<string, { singular: string; plural: string }> = {
  session: { singular: 'Sessão', plural: 'Sessões' },
  account: { singular: 'Conta vinculada', plural: 'Contas vinculadas' },
  verification: { singular: 'Verificação', plural: 'Verificações' },
  passkey: { singular: 'Chave de acesso', plural: 'Chaves de acesso' },
  jwks: { singular: 'Chave JWKS', plural: 'Chaves JWKS' },
  oauthClient: { singular: 'Cliente OAuth', plural: 'Clientes OAuth' },
  oauthResource: { singular: 'Recurso OAuth', plural: 'Recursos OAuth' },
  oauthClientResource: {
    singular: 'Recurso de cliente OAuth',
    plural: 'Recursos de cliente OAuth',
  },
  oauthRefreshToken: {
    singular: 'Token de atualização OAuth',
    plural: 'Tokens de atualização OAuth',
  },
  oauthAccessToken: { singular: 'Token de acesso OAuth', plural: 'Tokens de acesso OAuth' },
  oauthConsent: { singular: 'Consentimento OAuth', plural: 'Consentimentos OAuth' },
  oauthClientAssertion: {
    singular: 'Asserção de cliente OAuth',
    plural: 'Asserções de cliente OAuth',
  },
}

export default buildConfig({
  admin: {
    meta: { icons: brandIcons },
    components: {
      afterNavLinks: ['@/components/analytics/AdminAnalyticsPreference#AdminAnalyticsPreference'],
      providers: ['@/components/browserMonitoring/BrowserVitals#AdminBrowserMonitoring'],
      // The `BeforeLogin` component renders a message that you see while logging into your admin panel.
      // Feel free to delete this at any time. Simply remove the line below and the import `BeforeLogin` statement on line 15.
      beforeLogin: ['@/components/BeforeLogin#BeforeLogin'],
      // The `BeforeDashboard` component renders the 'welcome' block that you see after logging into your admin panel.
      // Feel free to delete this at any time. Simply remove the line below and the import `BeforeDashboard` statement on line 15.
      beforeDashboard: ['@/components/BeforeDashboard#BeforeDashboard'],
    },
    user: Users.slug,
  },
  collections: [
    Users,
    Pages,
    Categories,
    HerdGroups,
    Media,
    Auctions,
    AuctionApprovals,
    AuctionBids,
    AuctionNotifications,
  ],
  db: postgresAdapter({
    tablesFilter: ['!rate_limit_buckets'],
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
  email: createEmailAdapter(),
  endpoints: [
    requestOrder,
    expireReservations,
    auctionStatus,
    auctionWrite,
    settleDueAuctionsEndpoint,
    processAuctionNotificationsEndpoint,
    retryAuctionNotificationsEndpoint,
  ],
  globals: [Header, Footer],
  i18n: {
    fallbackLanguage: 'pt',
    supportedLanguages: { pt },
    translations: { pt: { general: { dashboard: 'Painel administrativo' } } },
  },
  logger: createPayloadLogger(),
  loggingLevels: {
    AuthenticationError: 'warn',
    Forbidden: 'warn',
    NotFound: false,
    ValidationError: 'warn',
  },
  plugins: [
    betterAuthCollections({
      betterAuthOptions,
      skipCollections: ['user'],
      adminGroup: 'Autenticação',
      roleField: 'roles',
      firstUserAdmin: isFirstUserAdminAllowed()
        ? {
            adminRole: 'admin',
            defaultRole: 'customer',
          }
        : false,
      customizeCollection: (modelKey, collection) => {
        const labels = betterAuthCollectionLabels[modelKey]
        return {
          ...collection,
          ...(labels ? { labels } : {}),
          admin: {
            ...collection.admin,
            description: `Gerado automaticamente pelo esquema de autenticação (${modelKey})`,
          },
        }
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
        loginViewComponent: '@/components/admin/AdminLoginView#AdminLoginView',
        logoutButtonComponent: '@/components/admin/AdminLogoutButton#AdminLogoutButton',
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
