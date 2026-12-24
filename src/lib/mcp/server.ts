import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { APIError, type RequiredDataFromCollectionSlug, type Where } from 'payload'
import { z } from 'zod'

import { ALLOWED_MEDIA_MIME_TYPES } from '@/collections/Media'
import { getGAMeasurementId } from '@/lib/analytics'
import {
  drainAuctionNotifications,
  requeueFailedAuctionNotifications,
} from '@/lib/auctions/notifications'
import { settleAuction, settleDueAuctions } from '@/lib/auctions/service'
import type { McpScope } from '@/lib/auth/options'
import { expireStaleReservations } from '@/lib/expireReservations'
import { getStorefrontAnalyticsSummary, isGA4DataApiConfigured } from '@/lib/ga4DataApi'
import { AVAILABILITY_VALUES, PREGNANCY_VALUES, SEX_VALUES } from '@/lib/livestock'
import type { McpAuthenticatedContext } from '@/lib/mcp/auth'
import { decodeBase64Media, fetchRemoteMedia } from '@/lib/mcp/media'
import { lexicalToPlainText, plainTextToLexical } from '@/lib/mcp/richText'
import { ORDER_STATUS_VALUES } from '@/lib/orderStatus'
import type {
  Category,
  Form,
  FormSubmission,
  HerdGroup,
  Media,
  Order,
  Product,
  Variant,
  VariantOption,
  VariantType,
} from '@/payload-types'
import { getServerSideURL } from '@/utilities/getURL'

export const MCP_SERVER_INFO = {
  name: 'fazenda-lermen-mcp',
  version: '1.0.0',
} as const

const BREED_VALUES = ['texel', 'angus', 'red-angus', 'crioulo'] as const
const AFFIX_VALUES = ['REAL', 'GILAR', 'Fazenda Lermen'] as const
const ANIMAL_CATEGORY_VALUES = [
  'cordeiro',
  'carneiro-reprodutor',
  'borrega-matriz',
  'touro-reprodutor',
  'novilha-matriz',
  'terneiro-lote',
] as const
const PRODUCT_STATUS_VALUES = ['draft', 'published'] as const
const IN_PROGRESS_ORDER_STATUSES = [
  'awaiting_payment',
  'partial_payment',
  'reserved',
  'documentation',
  'awaiting_pickup',
  'in_transit',
] as const

const galleryItemInputSchema = z.object({
  image: z.number().int().positive().describe('Media ID for the gallery image'),
  variantOption: z
    .number()
    .int()
    .positive()
    .optional()
    .describe('Optional variant option ID linked to this image'),
})

const metaInputSchema = z.object({
  title: z.string().optional().describe('SEO title'),
  description: z.string().optional().describe('SEO description'),
  image: z.number().int().positive().nullable().optional().describe('SEO image media ID'),
})

const livestockInputSchema = z.object({
  breed: z.enum(BREED_VALUES).optional().describe('Raça do animal'),
  affix: z.enum(AFFIX_VALUES).optional().describe('Afixo / Cabanha'),
  animalCategory: z.enum(ANIMAL_CATEGORY_VALUES).optional().describe('Categoria do animal'),
  sex: z.enum(SEX_VALUES).optional().describe('Sexo do animal ou lote'),
  registration: z.string().optional().describe('Registro genealógico (ex: ARCO PO, ABA PO)'),
  tattoo: z.string().optional().describe('Tatuagem ou identificação (ex: REAL 412)'),
  birthDate: z.string().optional().describe('Data de nascimento (ISO 8601)'),
  averageWeightKg: z.number().nonnegative().optional().describe('Peso médio em kg'),
  weighedAt: z.string().optional().describe('Data da pesagem (ISO 8601)'),
  ageMonths: z.number().int().nonnegative().optional().describe('Idade em meses'),
  lineage: z.string().optional().describe('Linhagem ou genealogia'),
  sire: z.string().optional().describe('Pai'),
  dam: z.string().optional().describe('Mãe'),
  pedigree: z.string().optional().describe('Pedigree / Observações genealógicas'),
  pregnancyStatus: z.enum(PREGNANCY_VALUES).optional().describe('Situação de prenhez'),
  reproductiveEvaluation: z.string().optional().describe('Avaliação reprodutiva'),
  geneticEvaluation: z.string().optional().describe('Avaliações genéticas / DEPs'),
  trainingAchievements: z.string().optional().describe('Treinamento e conquistas'),
  registrationCertificates: z
    .array(
      z.object({
        label: z.string().min(1).describe('Document title'),
        file: z.number().int().positive().describe('Media ID for the certificate file'),
      }),
    )
    .optional()
    .describe('Registration certificates linked to media records'),
  videos: z
    .array(
      z.object({
        title: z.string().optional().describe('Video title'),
        video: z.number().int().positive().optional().describe('Media ID for uploaded video file'),
        externalUrl: z.string().optional().describe('External video URL (YouTube/Vimeo)'),
      }),
    )
    .optional()
    .describe('Animal videos (uploaded media IDs or external URLs)'),
})

type ToolContent = {
  failure?: unknown
  content: Array<{ type: 'text'; text: string }>
  isError?: boolean
}

function jsonToolResult(data: unknown): ToolContent {
  return {
    content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
  }
}

function invalidArgsResult(message: string): ToolContent {
  return {
    isError: true,
    content: [
      {
        type: 'text',
        text: JSON.stringify({
          error: 'invalid_arguments',
          message,
        }),
      },
    ],
  }
}

function errorToolResult(error: unknown, fallbackMessage: string): ToolContent {
  if (error instanceof APIError && error.status >= 400 && error.status < 500) {
    return {
      isError: true,
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            error: 'api_error',
            status: error.status,
            message: error.message || fallbackMessage,
          }),
        },
      ],
    }
  }

  return {
    isError: true,
    failure: error,
    content: [
      {
        type: 'text',
        text: JSON.stringify({
          error: 'tool_error',
          message: fallbackMessage,
        }),
      },
    ],
  }
}

function requireScope(scopes: ReadonlySet<string>, requiredScope: McpScope): ToolContent | null {
  if (scopes.has(requiredScope)) return null
  return {
    isError: true,
    content: [
      {
        type: 'text',
        text: JSON.stringify({
          error: 'insufficient_scope',
          requiredScope,
          message: `Token is missing required scope "${requiredScope}".`,
        }),
      },
    ],
  }
}

function formatBRLFromCents(cents: number | null | undefined): string | null {
  if (typeof cents !== 'number' || !Number.isFinite(cents)) return null
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(cents / 100)
}

function toAbsoluteUrl(relativeOrAbsolute: string | null | undefined): string | null {
  if (!relativeOrAbsolute) return null
  try {
    return new URL(relativeOrAbsolute, getServerSideURL()).toString()
  } catch {
    return relativeOrAbsolute
  }
}

function extractNumericId(ref: number | { id: number } | null | undefined): number | null {
  if (typeof ref === 'number') return ref
  if (typeof ref === 'object' && ref !== null && typeof ref.id === 'number') return ref.id
  return null
}

function serializeCategoryRef(cat: number | Category) {
  if (typeof cat === 'object' && cat !== null) {
    return { id: cat.id, title: cat.title, slug: cat.slug }
  }
  return { id: cat }
}

function serializeMedia(media: Media) {
  return {
    id: media.id,
    alt: media.alt,
    captionText: lexicalToPlainText(media.caption),
    filename: media.filename ?? null,
    mimeType: media.mimeType ?? null,
    filesize: media.filesize ?? null,
    width: media.width ?? null,
    height: media.height ?? null,
    url: media.url ?? null,
    absoluteUrl: toAbsoluteUrl(media.url),
    createdAt: media.createdAt,
    updatedAt: media.updatedAt,
  }
}

function serializeMediaRef(ref: number | Media | null | undefined) {
  if (ref === null || ref === undefined) return null
  if (typeof ref === 'object') {
    return {
      id: ref.id,
      alt: ref.alt,
      url: ref.url ?? null,
      absoluteUrl: toAbsoluteUrl(ref.url),
      filename: ref.filename ?? null,
      mimeType: ref.mimeType ?? null,
      width: ref.width ?? null,
      height: ref.height ?? null,
    }
  }
  return { id: ref }
}

function serializeGallery(gallery: Product['gallery']) {
  return (gallery ?? []).map((row) => ({
    id: row.id ?? null,
    image: serializeMediaRef(row.image),
    variantOption:
      row.variantOption === null || row.variantOption === undefined
        ? null
        : typeof row.variantOption === 'object'
          ? {
              id: row.variantOption.id,
              label: row.variantOption.label,
              value: row.variantOption.value,
            }
          : { id: row.variantOption },
  }))
}

function serializeHerdGroupRef(hg: number | HerdGroup | null | undefined) {
  if (hg === null || hg === undefined) return null
  if (typeof hg === 'object') {
    return {
      id: hg.id,
      name: hg.name,
      totalHeads: hg.totalHeads,
    }
  }
  return { id: hg }
}

function serializeHerdGroup(hg: HerdGroup) {
  return {
    id: hg.id,
    name: hg.name,
    totalHeads: hg.totalHeads,
    notes: hg.notes ?? null,
    createdAt: hg.createdAt,
    updatedAt: hg.updatedAt,
  }
}

function serializeProductSummary(doc: Product) {
  const firstGalleryImage = doc.gallery?.[0]?.image ?? null
  const primaryImage = serializeMediaRef(firstGalleryImage ?? doc.meta?.image ?? null)

  return {
    id: doc.id,
    title: doc.title,
    slug: doc.slug,
    storefrontUrl: `${getServerSideURL().replace(/\/+$/, '')}/produtos/${doc.slug}`,
    status: doc._status ?? null,
    priceInBRL: doc.priceInBRL ?? null,
    priceInBRLFormatted: formatBRLFromCents(doc.priceInBRL),
    priceInBRLEnabled: doc.priceInBRLEnabled ?? false,
    inventory: doc.inventory ?? null,
    availability: doc.availability ?? 'available',
    auctionOnly: doc.auctionOnly ?? false,
    featured: doc.featured ?? false,
    negotiablePrice: doc.negotiablePrice ?? false,
    soldAt: doc.soldAt ?? null,
    headCount: doc.headCount ?? 1,
    herdGroup: serializeHerdGroupRef(doc.herdGroup),
    galleryCount: doc.gallery?.length ?? 0,
    primaryImage,
    enableVariants: doc.enableVariants ?? false,
    livestock: doc.livestock ?? null,
    categories: (doc.categories ?? []).map(serializeCategoryRef),
    updatedAt: doc.updatedAt,
  }
}

function serializeLivestockDetail(livestock: Product['livestock']) {
  if (!livestock) return null
  return {
    ...livestock,
    registrationCertificates: (livestock.registrationCertificates ?? []).map((cert) => ({
      id: cert.id ?? null,
      label: cert.label,
      file: serializeMediaRef(cert.file),
    })),
    videos: (livestock.videos ?? []).map((item) => ({
      id: item.id ?? null,
      title: item.title ?? null,
      video: serializeMediaRef(item.video),
      externalUrl: item.externalUrl ?? null,
    })),
  }
}

function serializeVariant(variant: Variant) {
  return {
    id: variant.id,
    title: variant.title ?? null,
    status: variant._status ?? null,
    priceInBRL: variant.priceInBRL ?? null,
    priceInBRLFormatted: formatBRLFromCents(variant.priceInBRL),
    priceInBRLEnabled: variant.priceInBRLEnabled ?? false,
    inventory: variant.inventory ?? null,
    headCount: variant.headCount ?? 1,
    options: (variant.options ?? []).map((option) =>
      typeof option === 'object' && option !== null
        ? { id: option.id, label: option.label, value: option.value }
        : { id: option },
    ),
    updatedAt: variant.updatedAt,
  }
}

function serializeOrderSummary(order: Order) {
  return {
    id: order.id,
    status: order.status ?? null,
    amount: order.amount ?? null,
    amountFormatted: formatBRLFromCents(order.amount),
    currency: order.currency ?? null,
    buyerName: order.buyerName ?? null,
    buyerPhone: order.buyerPhone ?? null,
    customerEmail: order.customerEmail ?? null,
    depositPaid: order.depositPaid ?? false,
    reservationExpiresAt: order.reservationExpiresAt ?? null,
    itemsCount: order.items?.length ?? 0,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
  }
}

function serializeOrderDetail(order: Order) {
  return {
    id: order.id,
    status: order.status ?? null,
    amount: order.amount ?? null,
    amountFormatted: formatBRLFromCents(order.amount),
    currency: order.currency ?? null,
    buyerName: order.buyerName ?? null,
    buyerPhone: order.buyerPhone ?? null,
    customerEmail: order.customerEmail ?? null,
    customer:
      order.customer === null || order.customer === undefined
        ? null
        : typeof order.customer === 'object'
          ? {
              id: order.customer.id,
              name: order.customer.name ?? null,
              email: order.customer.email,
            }
          : { id: order.customer },
    depositAmount: order.depositAmount ?? null,
    depositPaid: order.depositPaid ?? false,
    reservationExpiresAt: order.reservationExpiresAt ?? null,
    negotiatedAmount: order.negotiatedAmount ?? null,
    freightQuoteAmount: order.freightQuoteAmount ?? null,
    freightNotes: order.freightNotes ?? null,
    stockDeducted: order.stockDeducted ?? false,
    shippingAddress: order.shippingAddress ?? null,
    items: (order.items ?? []).map((item) => ({
      product:
        typeof item.product === 'object' && item.product !== null
          ? { id: item.product.id, title: item.product.title, slug: item.product.slug }
          : (item.product ?? null),
      variant:
        typeof item.variant === 'object' && item.variant !== null
          ? { id: item.variant.id, title: item.variant.title ?? null }
          : (item.variant ?? null),
      quantity: item.quantity,
    })),
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
  }
}

function serializeFormSubmission(submission: FormSubmission) {
  const form = submission.form as number | Form
  return {
    id: submission.id,
    form:
      typeof form === 'object' && form !== null ? { id: form.id, title: form.title } : { id: form },
    submissionData: (submission.submissionData ?? []).map((entry) => ({
      field: entry.field,
      value: entry.value,
    })),
    createdAt: submission.createdAt,
  }
}

function normalizeExistingGalleryRows(
  gallery: Product['gallery'],
): Array<{ image: number; variantOption?: number }> {
  const normalized: Array<{ image: number; variantOption?: number }> = []
  for (const row of gallery ?? []) {
    const imageId = extractNumericId(row.image as number | { id: number } | null | undefined)
    if (imageId === null) continue
    const variantOptionId = extractNumericId(
      row.variantOption as number | { id: number } | null | undefined,
    )
    normalized.push(
      variantOptionId !== null
        ? { image: imageId, variantOption: variantOptionId }
        : { image: imageId },
    )
  }
  return normalized
}

export function createAdminMcpServer(context: McpAuthenticatedContext): McpServer {
  const { claims, payload, scopes, user } = context
  const server = new McpServer(MCP_SERVER_INFO)
  const clientId = typeof claims.azp === 'string' ? claims.azp : undefined

  const withAuditLog = <TArgs>(
    toolName: string,
    handler: (args: TArgs) => Promise<ToolContent>,
  ) => {
    return async (args: TArgs): Promise<ToolContent> => {
      const startedAt = Date.now()
      const audit = { event: 'mcp.tool_call', adminId: user.id, clientId, tool: toolName }
      let response: ToolContent
      try {
        response = await handler(args)
      } catch (err) {
        payload.logger.error({
          ...audit,
          durationMs: Date.now() - startedAt,
          outcome: 'error',
          err,
        })
        throw err
      }
      const { failure, ...result } = response
      const fields = { ...audit, durationMs: Date.now() - startedAt }
      if ('failure' in response) {
        payload.logger.error({ ...fields, outcome: 'error', err: failure })
      } else if (result.isError) {
        payload.logger.warn({ ...fields, outcome: 'rejected' })
      } else {
        payload.logger.info({ ...fields, outcome: 'ok' }, 'MCP tool executed')
      }
      return result
    }
  }

  const READ_TOOL_ANNOTATIONS = {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  } as const

  // -------------------------------------------------------------------------
  // Read tools (scope: mcp:read)
  // -------------------------------------------------------------------------

  server.registerTool(
    'list_products',
    {
      description:
        '[scope: mcp:read] List products (drafts and published) with optional filters. Prices are in BRL centavos.',
      annotations: READ_TOOL_ANNOTATIONS,
      inputSchema: {
        search: z.string().optional().describe('Filter by product title (partial match)'),
        status: z.enum(PRODUCT_STATUS_VALUES).optional().describe('Filter by draft or published'),
        breed: z.enum(BREED_VALUES).optional().describe('Filter by livestock breed'),
        availability: z
          .enum(AVAILABILITY_VALUES)
          .optional()
          .describe('Filter by availability: available, reserved, or sold'),
        featured: z.boolean().optional().describe('Filter by featured flag'),
        herdGroupId: z.number().int().positive().optional().describe('Filter by herd group ID'),
        categoryId: z.number().int().positive().optional().describe('Filter by category ID'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(50)
          .optional()
          .describe('Max docs per page (default 20)'),
        page: z.number().int().min(1).optional().describe('Page number (default 1)'),
      },
    },
    withAuditLog(
      'list_products',
      async ({
        search,
        status,
        breed,
        availability,
        featured,
        herdGroupId,
        categoryId,
        limit = 20,
        page = 1,
      }) => {
        const denied = requireScope(scopes, 'mcp:read')
        if (denied) return denied

        try {
          const conditions: Where[] = []
          if (search?.trim()) {
            conditions.push({ title: { like: search.trim() } })
          }
          if (status) {
            conditions.push({ _status: { equals: status } })
          }
          if (breed) {
            conditions.push({ 'livestock.breed': { equals: breed } })
          }
          if (availability) {
            conditions.push({ availability: { equals: availability } })
          }
          if (featured !== undefined) {
            conditions.push({ featured: { equals: featured } })
          }
          if (herdGroupId !== undefined) {
            conditions.push({ herdGroup: { equals: herdGroupId } })
          }
          if (categoryId !== undefined) {
            conditions.push({ categories: { equals: categoryId } })
          }

          const result = await payload.find({
            collection: 'products',
            draft: true,
            where: conditions.length > 0 ? { and: conditions } : undefined,
            depth: 1,
            limit,
            page,
            sort: '-updatedAt',
            user,
            overrideAccess: false,
          })

          return jsonToolResult({
            totalDocs: result.totalDocs,
            page: result.page,
            totalPages: result.totalPages,
            docs: result.docs.map(serializeProductSummary),
          })
        } catch (error) {
          return errorToolResult(error, 'Failed to list products.')
        }
      },
    ),
  )

  server.registerTool(
    'get_product',
    {
      description:
        '[scope: mcp:read] Fetch a single product (including drafts), gallery media, description text, SEO meta, and variants by ID or slug. Prices are in BRL centavos.',
      annotations: READ_TOOL_ANNOTATIONS,
      inputSchema: {
        id: z.number().int().positive().optional().describe('Product ID'),
        slug: z.string().min(1).optional().describe('Product slug'),
      },
    },
    withAuditLog('get_product', async ({ id, slug }) => {
      const denied = requireScope(scopes, 'mcp:read')
      if (denied) return denied

      if (id === undefined && !slug) {
        return invalidArgsResult('Provide either "id" or "slug".')
      }

      try {
        let product: Product | null = null

        if (id !== undefined) {
          product = await payload.findByID({
            collection: 'products',
            id,
            draft: true,
            depth: 2,
            user,
            overrideAccess: false,
          })
        } else if (slug) {
          const found = await payload.find({
            collection: 'products',
            draft: true,
            where: { slug: { equals: slug } },
            depth: 2,
            limit: 1,
            user,
            overrideAccess: false,
          })
          product = found.docs[0] ?? null
        }

        if (!product) {
          return {
            isError: true,
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  error: 'not_found',
                  message: 'Product not found.',
                }),
              },
            ],
          }
        }

        const variantsResult = await payload.find({
          collection: 'variants',
          draft: true,
          where: { product: { equals: product.id } },
          depth: 1,
          limit: 100,
          user,
          overrideAccess: false,
        })

        return jsonToolResult({
          ...serializeProductSummary(product),
          descriptionText: lexicalToPlainText(product.description),
          gallery: serializeGallery(product.gallery),
          livestock: serializeLivestockDetail(product.livestock),
          relatedProducts: (product.relatedProducts ?? []).map((rel) =>
            typeof rel === 'object' && rel !== null
              ? { id: rel.id, title: rel.title, slug: rel.slug }
              : { id: rel },
          ),
          meta: product.meta
            ? {
                title: product.meta.title ?? null,
                description: product.meta.description ?? null,
                image: serializeMediaRef(product.meta.image),
              }
            : null,
          variants: variantsResult.docs.map(serializeVariant),
        })
      } catch (error) {
        return errorToolResult(error, 'Failed to fetch product.')
      }
    }),
  )

  server.registerTool(
    'list_categories',
    {
      description: '[scope: mcp:read] List product categories sorted by title.',
      annotations: READ_TOOL_ANNOTATIONS,
      inputSchema: {
        limit: z
          .number()
          .int()
          .min(1)
          .max(100)
          .optional()
          .describe('Max categories to return (default 50)'),
      },
    },
    withAuditLog('list_categories', async ({ limit = 50 }) => {
      const denied = requireScope(scopes, 'mcp:read')
      if (denied) return denied

      try {
        const result = await payload.find({
          collection: 'categories',
          limit,
          sort: 'title',
          user,
          overrideAccess: false,
        })

        return jsonToolResult({
          totalDocs: result.totalDocs,
          docs: result.docs.map((doc) => ({
            id: doc.id,
            title: doc.title,
            slug: doc.slug,
          })),
        })
      } catch (error) {
        return errorToolResult(error, 'Failed to list categories.')
      }
    }),
  )

  server.registerTool(
    'list_variant_types',
    {
      description: '[scope: mcp:read] List variant types and their available variant options.',
      annotations: READ_TOOL_ANNOTATIONS,
      inputSchema: {
        limit: z
          .number()
          .int()
          .min(1)
          .max(50)
          .optional()
          .describe('Max variant types to return (default 50)'),
      },
    },
    withAuditLog('list_variant_types', async ({ limit = 50 }) => {
      const denied = requireScope(scopes, 'mcp:read')
      if (denied) return denied

      try {
        const [typesResult, optionsResult] = await Promise.all([
          payload.find({
            collection: 'variantTypes',
            depth: 1,
            limit,
            sort: 'label',
            user,
            overrideAccess: false,
          }),
          payload.find({
            collection: 'variantOptions',
            depth: 0,
            limit: 200,
            sort: 'label',
            user,
            overrideAccess: false,
          }),
        ])

        const optionsByType = new Map<number, Array<{ id: number; label: string; value: string }>>()
        for (const opt of optionsResult.docs as VariantOption[]) {
          const typeId = extractNumericId(
            opt.variantType as number | VariantType | null | undefined,
          )
          if (typeId === null) continue
          const existing = optionsByType.get(typeId) ?? []
          existing.push({ id: opt.id, label: opt.label, value: opt.value })
          optionsByType.set(typeId, existing)
        }

        return jsonToolResult({
          totalDocs: typesResult.totalDocs,
          docs: typesResult.docs.map((typeDoc) => ({
            id: typeDoc.id,
            name: typeDoc.name,
            label: typeDoc.label,
            options: optionsByType.get(typeDoc.id) ?? [],
          })),
        })
      } catch (error) {
        return errorToolResult(error, 'Failed to list variant types.')
      }
    }),
  )

  server.registerTool(
    'list_media',
    {
      description:
        '[scope: mcp:read] List uploaded media files (photos, videos, certificates) with optional search or MIME prefix filter.',
      annotations: READ_TOOL_ANNOTATIONS,
      inputSchema: {
        search: z.string().optional().describe('Filter by alt text or filename (partial match)'),
        mimeTypePrefix: z
          .string()
          .optional()
          .describe('Filter by MIME type prefix (e.g. "image/", "video/", "application/pdf")'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(50)
          .optional()
          .describe('Max docs per page (default 20)'),
        page: z.number().int().min(1).optional().describe('Page number (default 1)'),
      },
    },
    withAuditLog('list_media', async ({ search, mimeTypePrefix, limit = 20, page = 1 }) => {
      const denied = requireScope(scopes, 'mcp:read')
      if (denied) return denied

      try {
        const conditions: Where[] = []
        if (search?.trim()) {
          const term = search.trim()
          conditions.push({
            or: [{ alt: { like: term } }, { filename: { like: term } }],
          })
        }
        if (mimeTypePrefix?.trim()) {
          conditions.push({ mimeType: { like: mimeTypePrefix.trim() } })
        }

        const result = await payload.find({
          collection: 'media',
          where: conditions.length > 0 ? { and: conditions } : undefined,
          depth: 0,
          limit,
          page,
          sort: '-createdAt',
          user,
          overrideAccess: false,
        })

        return jsonToolResult({
          totalDocs: result.totalDocs,
          page: result.page,
          totalPages: result.totalPages,
          docs: result.docs.map(serializeMedia),
        })
      } catch (error) {
        return errorToolResult(error, 'Failed to list media.')
      }
    }),
  )

  server.registerTool(
    'get_media',
    {
      description: '[scope: mcp:read] Fetch metadata for a single uploaded media record by ID.',
      annotations: READ_TOOL_ANNOTATIONS,
      inputSchema: {
        id: z.number().int().positive().describe('Media ID'),
      },
    },
    withAuditLog('get_media', async ({ id }) => {
      const denied = requireScope(scopes, 'mcp:read')
      if (denied) return denied

      try {
        const media = await payload.findByID({
          collection: 'media',
          id,
          depth: 0,
          user,
          overrideAccess: false,
        })
        return jsonToolResult(serializeMedia(media))
      } catch (error) {
        return errorToolResult(error, 'Failed to fetch media.')
      }
    }),
  )

  server.registerTool(
    'list_herd_groups',
    {
      description: '[scope: mcp:read] List shared herd groups sorted by name.',
      annotations: READ_TOOL_ANNOTATIONS,
      inputSchema: {
        limit: z
          .number()
          .int()
          .min(1)
          .max(100)
          .optional()
          .describe('Max herd groups to return (default 50)'),
      },
    },
    withAuditLog('list_herd_groups', async ({ limit = 50 }) => {
      const denied = requireScope(scopes, 'mcp:read')
      if (denied) return denied

      try {
        const result = await payload.find({
          collection: 'herdGroups',
          limit,
          sort: 'name',
          user,
          overrideAccess: false,
        })

        return jsonToolResult({
          totalDocs: result.totalDocs,
          docs: result.docs.map(serializeHerdGroup),
        })
      } catch (error) {
        return errorToolResult(error, 'Failed to list herd groups.')
      }
    }),
  )

  server.registerTool(
    'list_orders',
    {
      description:
        '[scope: mcp:read] List store orders with optional status or buyer search filter. Amounts are in BRL centavos.',
      annotations: READ_TOOL_ANNOTATIONS,
      inputSchema: {
        status: z.enum(ORDER_STATUS_VALUES).optional().describe('Filter by order status'),
        search: z
          .string()
          .optional()
          .describe('Filter by buyer name, email, or phone (partial match)'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(50)
          .optional()
          .describe('Max docs per page (default 20)'),
        page: z.number().int().min(1).optional().describe('Page number (default 1)'),
      },
    },
    withAuditLog('list_orders', async ({ status, search, limit = 20, page = 1 }) => {
      const denied = requireScope(scopes, 'mcp:read')
      if (denied) return denied

      try {
        const conditions: Where[] = []
        if (status) {
          conditions.push({ status: { equals: status } })
        }
        if (search?.trim()) {
          const term = search.trim()
          conditions.push({
            or: [
              { buyerName: { like: term } },
              { customerEmail: { like: term } },
              { buyerPhone: { like: term } },
            ],
          })
        }

        const result = await payload.find({
          collection: 'orders',
          where: conditions.length > 0 ? { and: conditions } : undefined,
          depth: 0,
          limit,
          page,
          sort: '-createdAt',
          user,
          overrideAccess: false,
        })

        return jsonToolResult({
          totalDocs: result.totalDocs,
          page: result.page,
          totalPages: result.totalPages,
          docs: result.docs.map(serializeOrderSummary),
        })
      } catch (error) {
        return errorToolResult(error, 'Failed to list orders.')
      }
    }),
  )

  server.registerTool(
    'get_order',
    {
      description:
        '[scope: mcp:read] Fetch full safe details for a single order by ID (sensitive tokens are omitted). Amounts are in BRL centavos.',
      annotations: READ_TOOL_ANNOTATIONS,
      inputSchema: {
        id: z.number().int().positive().describe('Order ID'),
      },
    },
    withAuditLog('get_order', async ({ id }) => {
      const denied = requireScope(scopes, 'mcp:read')
      if (denied) return denied

      try {
        const order = await payload.findByID({
          collection: 'orders',
          id,
          depth: 2,
          user,
          overrideAccess: false,
        })

        return jsonToolResult(serializeOrderDetail(order))
      } catch (error) {
        return errorToolResult(error, 'Failed to fetch order.')
      }
    }),
  )

  server.registerTool(
    'list_form_submissions',
    {
      description:
        '[scope: mcp:read] List contact and inquiry form submissions sorted newest first.',
      annotations: READ_TOOL_ANNOTATIONS,
      inputSchema: {
        formId: z.number().int().positive().optional().describe('Filter by form ID'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(50)
          .optional()
          .describe('Max docs per page (default 20)'),
        page: z.number().int().min(1).optional().describe('Page number (default 1)'),
      },
    },
    withAuditLog('list_form_submissions', async ({ formId, limit = 20, page = 1 }) => {
      const denied = requireScope(scopes, 'mcp:read')
      if (denied) return denied

      try {
        const result = await payload.find({
          collection: 'form-submissions',
          where: formId !== undefined ? { form: { equals: formId } } : undefined,
          depth: 1,
          limit,
          page,
          sort: '-createdAt',
          user,
          overrideAccess: false,
        })

        return jsonToolResult({
          totalDocs: result.totalDocs,
          page: result.page,
          totalPages: result.totalPages,
          docs: result.docs.map(serializeFormSubmission),
        })
      } catch (error) {
        return errorToolResult(error, 'Failed to list form submissions.')
      }
    }),
  )

  server.registerTool(
    'get_store_summary',
    {
      description:
        '[scope: mcp:read] Return aggregate counts of products, orders by status, media, herd groups, and form submissions, plus the authenticated admin context.',
      annotations: READ_TOOL_ANNOTATIONS,
      inputSchema: {},
    },
    withAuditLog('get_store_summary', async () => {
      const denied = requireScope(scopes, 'mcp:read')
      if (denied) return denied

      try {
        const [
          publishedProducts,
          draftProducts,
          outOfStockProducts,
          pendingOrders,
          processingOrders,
          inProgressOrders,
          completedOrders,
          cancelledOrders,
          refundedOrders,
          mediaCount,
          herdGroupsCount,
          formSubmissionsCount,
        ] = await Promise.all([
          payload.count({
            collection: 'products',
            where: { _status: { equals: 'published' } },
            user,
            overrideAccess: false,
          }),
          payload.count({
            collection: 'products',
            where: { _status: { equals: 'draft' } },
            user,
            overrideAccess: false,
          }),
          payload.count({
            collection: 'products',
            where: {
              and: [
                { enableVariants: { not_equals: true } },
                { inventory: { less_than_equal: 0 } },
              ],
            },
            user,
            overrideAccess: false,
          }),
          payload.count({
            collection: 'orders',
            where: { status: { equals: 'pending' } },
            user,
            overrideAccess: false,
          }),
          payload.count({
            collection: 'orders',
            where: { status: { equals: 'processing' } },
            user,
            overrideAccess: false,
          }),
          payload.count({
            collection: 'orders',
            where: { status: { in: [...IN_PROGRESS_ORDER_STATUSES] } },
            user,
            overrideAccess: false,
          }),
          payload.count({
            collection: 'orders',
            where: { status: { equals: 'completed' } },
            user,
            overrideAccess: false,
          }),
          payload.count({
            collection: 'orders',
            where: { status: { equals: 'cancelled' } },
            user,
            overrideAccess: false,
          }),
          payload.count({
            collection: 'orders',
            where: { status: { equals: 'refunded' } },
            user,
            overrideAccess: false,
          }),
          payload.count({
            collection: 'media',
            user,
            overrideAccess: false,
          }),
          payload.count({
            collection: 'herdGroups',
            user,
            overrideAccess: false,
          }),
          payload.count({
            collection: 'form-submissions',
            user,
            overrideAccess: false,
          }),
        ])

        return jsonToolResult({
          products: {
            published: publishedProducts.totalDocs,
            draft: draftProducts.totalDocs,
            outOfStock: outOfStockProducts.totalDocs,
          },
          orders: {
            pending: pendingOrders.totalDocs,
            processing: processingOrders.totalDocs,
            inProgress: inProgressOrders.totalDocs,
            completed: completedOrders.totalDocs,
            cancelled: cancelledOrders.totalDocs,
            refunded: refundedOrders.totalDocs,
          },
          mediaCount: mediaCount.totalDocs,
          herdGroupsCount: herdGroupsCount.totalDocs,
          formSubmissionsCount: formSubmissionsCount.totalDocs,
          authenticatedAdmin: {
            id: user.id,
            email: user.email,
            name: user.name ?? null,
          },
          grantedScopes: Array.from(scopes),
        })
      } catch (error) {
        return errorToolResult(error, 'Failed to build store summary.')
      }
    }),
  )

  // -------------------------------------------------------------------------
  // Media, catalog, variant, category & herd group write tools (scope: products:write)
  // -------------------------------------------------------------------------

  server.registerTool(
    'upload_media',
    {
      description:
        '[scope: products:write] Upload an image, video, or PDF (from base64/data URI or HTTPS sourceUrl) to the media library, and optionally attach it to a product gallery and/or SEO meta image. Preserves draft status when attaching to a draft product.',
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
      inputSchema: {
        alt: z.string().min(1).describe('Required alt text describing the media'),
        base64: z
          .string()
          .optional()
          .describe(
            'Base64 file payload or data:<mime>;base64,... URI (mutually exclusive with sourceUrl)',
          ),
        sourceUrl: z
          .string()
          .optional()
          .describe('Public HTTPS URL to download the media from (mutually exclusive with base64)'),
        filename: z.string().optional().describe('Optional preferred filename'),
        mimeType: z
          .enum(ALLOWED_MEDIA_MIME_TYPES)
          .optional()
          .describe('Optional declared MIME type (verified against magic bytes)'),
        caption: z.string().optional().describe('Optional plain-text caption'),
        attachToProductId: z
          .number()
          .int()
          .positive()
          .optional()
          .describe('Optional product ID to attach this media to in its gallery'),
        variantOptionId: z
          .number()
          .int()
          .positive()
          .optional()
          .describe('Optional variant option ID when attaching to a product gallery'),
        galleryPosition: z
          .enum(['append', 'prepend'])
          .optional()
          .describe('Where to insert in the product gallery (default: append)'),
        setAsMetaImage: z
          .boolean()
          .optional()
          .describe('Set the uploaded media as the attached product SEO meta image'),
      },
    },
    withAuditLog(
      'upload_media',
      async ({
        alt,
        base64,
        sourceUrl,
        filename,
        mimeType,
        caption,
        attachToProductId,
        variantOptionId,
        galleryPosition = 'append',
        setAsMetaImage = false,
      }) => {
        const denied = requireScope(scopes, 'products:write')
        if (denied) return denied

        const hasBase64 = Boolean(base64?.trim())
        const hasSourceUrl = Boolean(sourceUrl?.trim())
        if (hasBase64 === hasSourceUrl) {
          return invalidArgsResult('Provide exactly one of "base64" or "sourceUrl".')
        }

        try {
          let targetProduct: Product | null = null
          if (attachToProductId !== undefined) {
            targetProduct = await payload.findByID({
              collection: 'products',
              id: attachToProductId,
              draft: true,
              depth: 0,
              user,
              overrideAccess: false,
            })
          }

          const ingested = hasBase64
            ? decodeBase64Media({
                base64: base64 as string,
                mimeType,
                filename,
                alt,
              })
            : await fetchRemoteMedia({
                sourceUrl: sourceUrl as string,
                mimeType,
                filename,
                alt,
              })

          const mediaData: Record<string, unknown> = { alt: alt.trim() }
          if (caption !== undefined) {
            mediaData.caption = plainTextToLexical(caption)
          }

          const createdMedia = await payload.create({
            collection: 'media',
            data: mediaData as RequiredDataFromCollectionSlug<'media'>,
            file: ingested.file,
            user,
            overrideAccess: false,
          })

          let attachedProduct: Product | null = null
          if (targetProduct) {
            const existingRows = normalizeExistingGalleryRows(targetProduct.gallery)
            const newRow =
              variantOptionId !== undefined
                ? { image: createdMedia.id, variantOption: variantOptionId }
                : { image: createdMedia.id }
            const nextGallery =
              galleryPosition === 'prepend' ? [newRow, ...existingRows] : [...existingRows, newRow]

            const productUpdate: Record<string, unknown> = {
              gallery: nextGallery,
              _status: targetProduct._status ?? 'draft',
            }
            if (setAsMetaImage) {
              productUpdate.meta = {
                ...(targetProduct.meta ?? {}),
                image: createdMedia.id,
              }
            }

            attachedProduct = await payload.update({
              collection: 'products',
              id: targetProduct.id,
              draft: (targetProduct._status ?? 'draft') === 'draft',
              data: productUpdate as Partial<Product>,
              user,
              overrideAccess: false,
            })
          }

          return jsonToolResult({
            media: serializeMedia(createdMedia),
            ...(attachedProduct
              ? { attachedProduct: serializeProductSummary(attachedProduct) }
              : {}),
          })
        } catch (error) {
          return errorToolResult(error, 'Failed to upload media.')
        }
      },
    ),
  )

  server.registerTool(
    'update_media',
    {
      description:
        '[scope: products:write] Update alt text and/or plain-text caption on an existing media record.',
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      inputSchema: {
        id: z.number().int().positive().describe('Media ID to update'),
        alt: z.string().min(1).optional().describe('Updated alt text'),
        caption: z
          .string()
          .nullable()
          .optional()
          .describe('Updated plain-text caption (empty string or null clears caption)'),
      },
    },
    withAuditLog('update_media', async ({ id, alt, caption }) => {
      const denied = requireScope(scopes, 'products:write')
      if (denied) return denied

      if (alt === undefined && caption === undefined) {
        return invalidArgsResult('Provide at least one of "alt" or "caption".')
      }

      try {
        const data: Record<string, unknown> = {}
        if (alt !== undefined) data.alt = alt.trim()
        if (caption !== undefined) {
          data.caption = caption === null ? null : plainTextToLexical(caption)
        }

        const updated = await payload.update({
          collection: 'media',
          id,
          data: data as Partial<Media>,
          user,
          overrideAccess: false,
        })

        return jsonToolResult(serializeMedia(updated))
      } catch (error) {
        return errorToolResult(error, 'Failed to update media.')
      }
    }),
  )

  server.registerTool(
    'delete_media',
    {
      description:
        '[scope: products:write] SENSITIVE WRITE: Permanently delete a media record and its file by ID. Confirm with the admin before calling.',
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
      inputSchema: {
        id: z.number().int().positive().describe('Media ID to delete'),
      },
    },
    withAuditLog('delete_media', async ({ id }) => {
      const denied = requireScope(scopes, 'products:write')
      if (denied) return denied

      try {
        await payload.delete({
          collection: 'media',
          id,
          user,
          overrideAccess: false,
        })
        return jsonToolResult({ deleted: true, id })
      } catch (error) {
        return errorToolResult(error, 'Failed to delete media.')
      }
    }),
  )

  server.registerTool(
    'create_product',
    {
      description:
        '[scope: products:write] Create a new product listing (defaults to "draft"). Setting status to "published" publishes the product live on the public storefront. priceInBRL must be an integer in BRL centavos (e.g. 680000 = R$ 6.800,00).',
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
      inputSchema: {
        title: z.string().min(1).describe('Product title'),
        slug: z.string().min(1).optional().describe('Optional URL slug'),
        description: z
          .string()
          .optional()
          .describe('Plain-text product description (converted to rich text paragraphs)'),
        priceInBRL: z
          .number()
          .int()
          .nonnegative()
          .optional()
          .describe('Price in BRL centavos (integer, e.g. 680000 = R$ 6.800,00)'),
        priceInBRLEnabled: z
          .boolean()
          .optional()
          .describe('Whether BRL price is enabled (defaults to true when priceInBRL is provided)'),
        inventory: z.number().int().nonnegative().optional().describe('Available stock quantity'),
        availability: z
          .enum(AVAILABILITY_VALUES)
          .optional()
          .describe('Availability status: available, reserved, or sold'),
        featured: z.boolean().optional().describe('Whether the animal is featured'),
        negotiablePrice: z.boolean().optional().describe('Whether the price is negotiable'),
        herdGroup: z.number().int().positive().optional().describe('Shared herd group ID'),
        headCount: z.number().int().min(1).optional().describe('Heads per unit (default 1)'),
        categories: z.array(z.number().int().positive()).optional().describe('Category IDs'),
        relatedProducts: z
          .array(z.number().int().positive())
          .optional()
          .describe('Related product IDs'),
        enableVariants: z.boolean().optional().describe('Enable product variants'),
        variantTypes: z.array(z.number().int().positive()).optional().describe('Variant type IDs'),
        gallery: z
          .array(galleryItemInputSchema)
          .optional()
          .describe('Gallery image entries referencing uploaded media IDs'),
        meta: metaInputSchema.optional().describe('SEO metadata'),
        livestock: livestockInputSchema.optional().describe('Livestock / zootechnical details'),
        status: z
          .enum(PRODUCT_STATUS_VALUES)
          .optional()
          .describe('Initial status: draft (default) or published'),
      },
    },
    withAuditLog(
      'create_product',
      async ({
        title,
        slug,
        description,
        priceInBRL,
        priceInBRLEnabled,
        inventory,
        availability,
        featured,
        negotiablePrice,
        herdGroup,
        headCount,
        categories,
        relatedProducts,
        enableVariants,
        variantTypes,
        gallery,
        meta,
        livestock,
        status = 'draft',
      }) => {
        const denied = requireScope(scopes, 'products:write')
        if (denied) return denied

        try {
          const data: Record<string, unknown> = {
            title,
            _status: status,
          }

          if (slug !== undefined) data.slug = slug
          if (description !== undefined) {
            const lexical = plainTextToLexical(description)
            if (lexical) data.description = lexical
          }
          if (priceInBRL !== undefined) {
            data.priceInBRL = priceInBRL
            data.priceInBRLEnabled = priceInBRLEnabled ?? true
          } else if (priceInBRLEnabled !== undefined) {
            data.priceInBRLEnabled = priceInBRLEnabled
          }
          if (inventory !== undefined) data.inventory = inventory
          if (availability !== undefined) data.availability = availability
          if (featured !== undefined) data.featured = featured
          if (negotiablePrice !== undefined) data.negotiablePrice = negotiablePrice
          if (herdGroup !== undefined) data.herdGroup = herdGroup
          if (headCount !== undefined) data.headCount = headCount
          if (categories !== undefined) data.categories = categories
          if (relatedProducts !== undefined) data.relatedProducts = relatedProducts
          if (enableVariants !== undefined) data.enableVariants = enableVariants
          if (variantTypes !== undefined) data.variantTypes = variantTypes
          if (gallery !== undefined) data.gallery = gallery
          if (meta !== undefined) data.meta = meta
          if (livestock !== undefined) data.livestock = livestock

          const created = await payload.create({
            collection: 'products',
            draft: status === 'draft',
            data: data as RequiredDataFromCollectionSlug<'products'>,
            user,
            overrideAccess: false,
          })

          return jsonToolResult(serializeProductSummary(created))
        } catch (error) {
          return errorToolResult(error, 'Failed to create product.')
        }
      },
    ),
  )

  server.registerTool(
    'update_product',
    {
      description:
        '[scope: products:write] Update an existing product by ID. Livestock and SEO meta fields are merged with existing values. Draft status is preserved unless status is explicitly provided. priceInBRL is in BRL centavos.',
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      inputSchema: {
        id: z.number().int().positive().describe('Product ID to update'),
        title: z.string().min(1).optional().describe('Updated product title'),
        slug: z.string().min(1).optional().describe('Updated URL slug'),
        description: z
          .string()
          .nullable()
          .optional()
          .describe('Updated plain-text description (empty string or null clears description)'),
        priceInBRL: z
          .number()
          .int()
          .nonnegative()
          .optional()
          .describe('Updated price in BRL centavos (integer, e.g. 680000 = R$ 6.800,00)'),
        priceInBRLEnabled: z.boolean().optional().describe('Enable or disable BRL price'),
        inventory: z.number().int().nonnegative().optional().describe('Updated stock quantity'),
        availability: z
          .enum(AVAILABILITY_VALUES)
          .optional()
          .describe('Availability status: available, reserved, or sold'),
        auctionOnly: z
          .literal(false)
          .optional()
          .describe(
            'Restore direct sales after cancellation or settlement without a winning order',
          ),
        featured: z.boolean().optional().describe('Whether the animal is featured'),
        negotiablePrice: z.boolean().optional().describe('Whether the price is negotiable'),
        soldAt: z
          .string()
          .nullable()
          .optional()
          .describe('Sold timestamp (ISO 8601) or null to clear'),
        herdGroup: z
          .number()
          .int()
          .positive()
          .nullable()
          .optional()
          .describe('Shared herd group ID or null to unlink'),
        headCount: z.number().int().min(1).optional().describe('Heads per unit'),
        categories: z.array(z.number().int().positive()).optional().describe('Category IDs'),
        relatedProducts: z
          .array(z.number().int().positive())
          .optional()
          .describe('Related product IDs'),
        enableVariants: z.boolean().optional().describe('Enable or disable variants'),
        variantTypes: z.array(z.number().int().positive()).optional().describe('Variant type IDs'),
        gallery: z
          .array(galleryItemInputSchema)
          .optional()
          .describe('Replace full product gallery with media entries'),
        meta: metaInputSchema.optional().describe('Partial SEO metadata merged into existing meta'),
        livestock: livestockInputSchema
          .optional()
          .describe('Partial livestock details merged into existing values'),
        status: z.enum(PRODUCT_STATUS_VALUES).optional().describe('Set draft or published'),
      },
    },
    withAuditLog(
      'update_product',
      async ({
        id,
        title,
        slug,
        description,
        priceInBRL,
        priceInBRLEnabled,
        inventory,
        availability,
        auctionOnly,
        featured,
        negotiablePrice,
        soldAt,
        herdGroup,
        headCount,
        categories,
        relatedProducts,
        enableVariants,
        variantTypes,
        gallery,
        meta,
        livestock,
        status,
      }) => {
        const denied = requireScope(scopes, 'products:write')
        if (denied) return denied

        try {
          const existing = await payload.findByID({
            collection: 'products',
            id,
            draft: true,
            depth: 0,
            user,
            overrideAccess: false,
          })

          const nextStatus = status ?? existing._status ?? 'draft'
          const data: Record<string, unknown> = {
            _status: nextStatus,
          }

          if (title !== undefined) data.title = title
          if (slug !== undefined) data.slug = slug
          if (description !== undefined) {
            data.description = description === null ? null : plainTextToLexical(description)
          }
          if (priceInBRL !== undefined) data.priceInBRL = priceInBRL
          if (priceInBRLEnabled !== undefined) data.priceInBRLEnabled = priceInBRLEnabled
          if (inventory !== undefined) data.inventory = inventory
          if (availability !== undefined) data.availability = availability
          if (auctionOnly === false) data.auctionOnly = false
          if (featured !== undefined) data.featured = featured
          if (negotiablePrice !== undefined) data.negotiablePrice = negotiablePrice
          if (soldAt !== undefined) data.soldAt = soldAt
          if (herdGroup !== undefined) data.herdGroup = herdGroup
          if (headCount !== undefined) data.headCount = headCount
          if (categories !== undefined) data.categories = categories
          if (relatedProducts !== undefined) data.relatedProducts = relatedProducts
          if (enableVariants !== undefined) data.enableVariants = enableVariants
          if (variantTypes !== undefined) data.variantTypes = variantTypes
          if (gallery !== undefined) data.gallery = gallery

          if (meta !== undefined) {
            data.meta = {
              ...(existing.meta ?? {}),
              ...meta,
            }
          }

          if (livestock !== undefined) {
            data.livestock = {
              ...(existing.livestock ?? {}),
              ...livestock,
            }
          }

          const updated = await payload.update({
            collection: 'products',
            id,
            draft: nextStatus === 'draft',
            data: data as Partial<Product>,
            user,
            overrideAccess: false,
          })

          return jsonToolResult(serializeProductSummary(updated))
        } catch (error) {
          return errorToolResult(error, 'Failed to update product.')
        }
      },
    ),
  )

  server.registerTool(
    'update_product_gallery',
    {
      description:
        '[scope: products:write] Append, prepend, replace, or remove images in a product gallery using existing media IDs. Preserves draft status.',
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
      inputSchema: {
        productId: z.number().int().positive().describe('Product ID'),
        mode: z
          .enum(['append', 'prepend', 'replace', 'remove'])
          .describe('How to modify the gallery'),
        items: z
          .array(
            z.object({
              mediaId: z.number().int().positive().describe('Media ID'),
              variantOptionId: z
                .number()
                .int()
                .positive()
                .optional()
                .describe('Optional variant option ID'),
            }),
          )
          .min(1)
          .describe('Gallery media items to apply'),
        setAsMetaImage: z
          .boolean()
          .optional()
          .describe('Set the first provided item as meta.image (for append/prepend/replace)'),
      },
    },
    withAuditLog(
      'update_product_gallery',
      async ({ productId, mode, items, setAsMetaImage = false }) => {
        const denied = requireScope(scopes, 'products:write')
        if (denied) return denied

        try {
          const existing = await payload.findByID({
            collection: 'products',
            id: productId,
            draft: true,
            depth: 0,
            user,
            overrideAccess: false,
          })

          const existingRows = normalizeExistingGalleryRows(existing.gallery)
          const incomingRows = items.map((item) =>
            item.variantOptionId !== undefined
              ? { image: item.mediaId, variantOption: item.variantOptionId }
              : { image: item.mediaId },
          )

          let nextGallery: Array<{ image: number; variantOption?: number }>
          if (mode === 'append') {
            nextGallery = [...existingRows, ...incomingRows]
          } else if (mode === 'prepend') {
            nextGallery = [...incomingRows, ...existingRows]
          } else if (mode === 'replace') {
            nextGallery = incomingRows
          } else {
            const removeIds = new Set(items.map((item) => item.mediaId))
            nextGallery = existingRows.filter((row) => !removeIds.has(row.image))
          }

          const nextStatus = existing._status ?? 'draft'
          const updateData: Record<string, unknown> = {
            gallery: nextGallery,
            _status: nextStatus,
          }

          if (setAsMetaImage && mode !== 'remove') {
            updateData.meta = {
              ...(existing.meta ?? {}),
              image: items[0].mediaId,
            }
          }

          const updated = await payload.update({
            collection: 'products',
            id: productId,
            draft: nextStatus === 'draft',
            depth: 1,
            data: updateData as Partial<Product>,
            user,
            overrideAccess: false,
          })

          return jsonToolResult({
            id: updated.id,
            title: updated.title,
            slug: updated.slug,
            status: updated._status ?? null,
            gallery: serializeGallery(updated.gallery),
            meta: updated.meta
              ? {
                  title: updated.meta.title ?? null,
                  description: updated.meta.description ?? null,
                  image: serializeMediaRef(updated.meta.image),
                }
              : null,
          })
        } catch (error) {
          return errorToolResult(error, 'Failed to update product gallery.')
        }
      },
    ),
  )

  server.registerTool(
    'delete_product',
    {
      description:
        '[scope: products:write] SENSITIVE WRITE: Permanently delete a product listing by ID. Confirm with the admin before calling.',
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
      inputSchema: {
        id: z.number().int().positive().describe('Product ID to delete'),
      },
    },
    withAuditLog('delete_product', async ({ id }) => {
      const denied = requireScope(scopes, 'products:write')
      if (denied) return denied

      try {
        await payload.delete({
          collection: 'products',
          id,
          user,
          overrideAccess: false,
        })
        return jsonToolResult({ deleted: true, id })
      } catch (error) {
        return errorToolResult(error, 'Failed to delete product.')
      }
    }),
  )

  server.registerTool(
    'create_variant',
    {
      description:
        '[scope: products:write] Create a new variant for a product (defaults to "draft"). priceInBRL is in BRL centavos.',
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
      inputSchema: {
        productId: z.number().int().positive().describe('Parent product ID'),
        optionIds: z
          .array(z.number().int().positive())
          .min(1)
          .describe('Variant option IDs (from list_variant_types)'),
        title: z.string().min(1).optional().describe('Optional variant title'),
        priceInBRL: z
          .number()
          .int()
          .nonnegative()
          .optional()
          .describe('Price in BRL centavos (integer)'),
        priceInBRLEnabled: z.boolean().optional().describe('Enable BRL price'),
        inventory: z.number().int().nonnegative().optional().describe('Available stock quantity'),
        headCount: z.number().int().min(1).optional().describe('Heads per lot (default 1)'),
        status: z
          .enum(PRODUCT_STATUS_VALUES)
          .optional()
          .describe('Initial status: draft (default) or published'),
      },
    },
    withAuditLog(
      'create_variant',
      async ({
        productId,
        optionIds,
        title,
        priceInBRL,
        priceInBRLEnabled,
        inventory,
        headCount,
        status = 'draft',
      }) => {
        const denied = requireScope(scopes, 'products:write')
        if (denied) return denied

        try {
          const data: Record<string, unknown> = {
            product: productId,
            options: optionIds,
            _status: status,
          }
          if (title !== undefined) data.title = title
          if (priceInBRL !== undefined) {
            data.priceInBRL = priceInBRL
            data.priceInBRLEnabled = priceInBRLEnabled ?? true
          } else if (priceInBRLEnabled !== undefined) {
            data.priceInBRLEnabled = priceInBRLEnabled
          }
          if (inventory !== undefined) data.inventory = inventory
          if (headCount !== undefined) data.headCount = headCount

          const created = await payload.create({
            collection: 'variants',
            draft: status === 'draft',
            data: data as RequiredDataFromCollectionSlug<'variants'>,
            depth: 1,
            user,
            overrideAccess: false,
          })

          return jsonToolResult(serializeVariant(created))
        } catch (error) {
          return errorToolResult(error, 'Failed to create variant.')
        }
      },
    ),
  )

  server.registerTool(
    'update_variant',
    {
      description:
        '[scope: products:write] Update a product variant title, options, inventory, headCount, BRL price (centavos), or status by variant ID. Preserves draft status unless status is explicitly provided.',
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      inputSchema: {
        id: z.number().int().positive().describe('Variant ID to update'),
        title: z.string().min(1).optional().describe('Updated variant title'),
        optionIds: z
          .array(z.number().int().positive())
          .min(1)
          .optional()
          .describe('Updated variant option IDs'),
        inventory: z.number().int().nonnegative().optional().describe('Updated stock quantity'),
        headCount: z.number().int().min(1).optional().describe('Updated heads per lot'),
        priceInBRL: z
          .number()
          .int()
          .nonnegative()
          .optional()
          .describe('Updated price in BRL centavos (integer)'),
        priceInBRLEnabled: z.boolean().optional().describe('Enable or disable BRL price'),
        status: z.enum(PRODUCT_STATUS_VALUES).optional().describe('Set draft or published'),
      },
    },
    withAuditLog(
      'update_variant',
      async ({
        id,
        title,
        optionIds,
        inventory,
        headCount,
        priceInBRL,
        priceInBRLEnabled,
        status,
      }) => {
        const denied = requireScope(scopes, 'products:write')
        if (denied) return denied

        try {
          const existing = await payload.findByID({
            collection: 'variants',
            id,
            draft: true,
            depth: 0,
            user,
            overrideAccess: false,
          })

          const nextStatus = status ?? existing._status ?? 'draft'
          const data: Record<string, unknown> = {
            _status: nextStatus,
          }
          if (title !== undefined) data.title = title
          if (optionIds !== undefined) data.options = optionIds
          if (inventory !== undefined) data.inventory = inventory
          if (headCount !== undefined) data.headCount = headCount
          if (priceInBRL !== undefined) data.priceInBRL = priceInBRL
          if (priceInBRLEnabled !== undefined) data.priceInBRLEnabled = priceInBRLEnabled

          const updated = await payload.update({
            collection: 'variants',
            id,
            draft: nextStatus === 'draft',
            depth: 1,
            data: data as Partial<Variant>,
            user,
            overrideAccess: false,
          })

          return jsonToolResult(serializeVariant(updated))
        } catch (error) {
          return errorToolResult(error, 'Failed to update variant.')
        }
      },
    ),
  )

  server.registerTool(
    'delete_variant',
    {
      description:
        '[scope: products:write] SENSITIVE WRITE: Permanently delete a product variant by ID. Confirm with the admin before calling.',
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
      inputSchema: {
        id: z.number().int().positive().describe('Variant ID to delete'),
      },
    },
    withAuditLog('delete_variant', async ({ id }) => {
      const denied = requireScope(scopes, 'products:write')
      if (denied) return denied

      try {
        await payload.delete({
          collection: 'variants',
          id,
          user,
          overrideAccess: false,
        })
        return jsonToolResult({ deleted: true, id })
      } catch (error) {
        return errorToolResult(error, 'Failed to delete variant.')
      }
    }),
  )

  server.registerTool(
    'create_category',
    {
      description: '[scope: products:write] Create a new product category.',
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
      inputSchema: {
        title: z.string().min(1).describe('Category title'),
        slug: z.string().min(1).optional().describe('Optional URL slug'),
      },
    },
    withAuditLog('create_category', async ({ title, slug }) => {
      const denied = requireScope(scopes, 'products:write')
      if (denied) return denied

      try {
        const data: Record<string, unknown> = { title }
        if (slug !== undefined) data.slug = slug

        const created = await payload.create({
          collection: 'categories',
          data: data as RequiredDataFromCollectionSlug<'categories'>,
          user,
          overrideAccess: false,
        })

        return jsonToolResult({
          id: created.id,
          title: created.title,
          slug: created.slug,
        })
      } catch (error) {
        return errorToolResult(error, 'Failed to create category.')
      }
    }),
  )

  server.registerTool(
    'update_category',
    {
      description: '[scope: products:write] Update a product category title or slug by ID.',
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      inputSchema: {
        id: z.number().int().positive().describe('Category ID to update'),
        title: z.string().min(1).optional().describe('Updated category title'),
        slug: z.string().min(1).optional().describe('Updated URL slug'),
      },
    },
    withAuditLog('update_category', async ({ id, title, slug }) => {
      const denied = requireScope(scopes, 'products:write')
      if (denied) return denied

      if (title === undefined && slug === undefined) {
        return invalidArgsResult('Provide at least one of "title" or "slug".')
      }

      try {
        const data: Record<string, unknown> = {}
        if (title !== undefined) data.title = title
        if (slug !== undefined) data.slug = slug

        const updated = await payload.update({
          collection: 'categories',
          id,
          data: data as Partial<Category>,
          user,
          overrideAccess: false,
        })

        return jsonToolResult({
          id: updated.id,
          title: updated.title,
          slug: updated.slug,
        })
      } catch (error) {
        return errorToolResult(error, 'Failed to update category.')
      }
    }),
  )

  server.registerTool(
    'create_herd_group',
    {
      description: '[scope: products:write] Create a shared herd group for pooled livestock stock.',
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
      inputSchema: {
        name: z.string().min(1).describe('Herd group name'),
        totalHeads: z.number().int().min(0).describe('Total available heads in the herd'),
        notes: z.string().optional().describe('Optional notes'),
      },
    },
    withAuditLog('create_herd_group', async ({ name, totalHeads, notes }) => {
      const denied = requireScope(scopes, 'products:write')
      if (denied) return denied

      try {
        const data: Record<string, unknown> = { name, totalHeads }
        if (notes !== undefined) data.notes = notes

        const created = await payload.create({
          collection: 'herdGroups',
          data: data as RequiredDataFromCollectionSlug<'herdGroups'>,
          user,
          overrideAccess: false,
        })

        return jsonToolResult(serializeHerdGroup(created))
      } catch (error) {
        return errorToolResult(error, 'Failed to create herd group.')
      }
    }),
  )

  server.registerTool(
    'update_herd_group',
    {
      description: '[scope: products:write] Update a shared herd group by ID.',
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      inputSchema: {
        id: z.number().int().positive().describe('Herd group ID to update'),
        name: z.string().min(1).optional().describe('Updated herd group name'),
        totalHeads: z.number().int().min(0).optional().describe('Updated total available heads'),
        notes: z.string().nullable().optional().describe('Updated notes or null to clear'),
      },
    },
    withAuditLog('update_herd_group', async ({ id, name, totalHeads, notes }) => {
      const denied = requireScope(scopes, 'products:write')
      if (denied) return denied

      if (name === undefined && totalHeads === undefined && notes === undefined) {
        return invalidArgsResult('Provide at least one of "name", "totalHeads", or "notes".')
      }

      try {
        const data: Record<string, unknown> = {}
        if (name !== undefined) data.name = name
        if (totalHeads !== undefined) data.totalHeads = totalHeads
        if (notes !== undefined) data.notes = notes

        const updated = await payload.update({
          collection: 'herdGroups',
          id,
          data: data as Partial<HerdGroup>,
          user,
          overrideAccess: false,
        })

        return jsonToolResult(serializeHerdGroup(updated))
      } catch (error) {
        return errorToolResult(error, 'Failed to update herd group.')
      }
    }),
  )

  // -------------------------------------------------------------------------
  // Order management tools (scope: orders:approve)
  // -------------------------------------------------------------------------

  server.registerTool(
    'update_order_status',
    {
      description:
        '[scope: orders:approve] SENSITIVE WRITE: Transition a customer order status (approval, fulfillment, cancellation, or refund). Confirm the order ID, buyer, amount, and target status with the admin before calling. Pending orders must move to "processing" (approved) or "cancelled" before completing.',
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
      inputSchema: {
        id: z.number().int().positive().describe('Order ID'),
        status: z.enum(ORDER_STATUS_VALUES).describe('Target order status'),
      },
    },
    withAuditLog('update_order_status', async ({ id, status }) => {
      const denied = requireScope(scopes, 'orders:approve')
      if (denied) return denied

      try {
        const updated = await payload.update({
          collection: 'orders',
          id,
          data: { status },
          depth: 2,
          user,
          overrideAccess: false,
        })

        return jsonToolResult(serializeOrderDetail(updated))
      } catch (error) {
        return errorToolResult(error, 'Failed to update order status.')
      }
    }),
  )

  server.registerTool(
    'update_order_details',
    {
      description:
        '[scope: orders:approve] Update order negotiation, deposit, reservation expiration, or freight quote details without changing status. Monetary amounts are in BRL centavos.',
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      inputSchema: {
        id: z.number().int().positive().describe('Order ID'),
        depositAmount: z
          .number()
          .int()
          .nonnegative()
          .nullable()
          .optional()
          .describe('Deposit amount in BRL centavos'),
        depositPaid: z.boolean().optional().describe('Whether deposit has been paid'),
        reservationExpiresAt: z
          .string()
          .nullable()
          .optional()
          .describe('Reservation expiration timestamp (ISO 8601) or null to clear'),
        negotiatedAmount: z
          .number()
          .int()
          .nonnegative()
          .nullable()
          .optional()
          .describe('Negotiated total amount in BRL centavos'),
        freightQuoteAmount: z
          .number()
          .int()
          .nonnegative()
          .nullable()
          .optional()
          .describe('Freight quote amount in BRL centavos'),
        freightNotes: z
          .string()
          .nullable()
          .optional()
          .describe('Freight/transport notes or null to clear'),
      },
    },
    withAuditLog(
      'update_order_details',
      async ({
        id,
        depositAmount,
        depositPaid,
        reservationExpiresAt,
        negotiatedAmount,
        freightQuoteAmount,
        freightNotes,
      }) => {
        const denied = requireScope(scopes, 'orders:approve')
        if (denied) return denied

        const data: Record<string, unknown> = {}
        if (depositAmount !== undefined) data.depositAmount = depositAmount
        if (depositPaid !== undefined) data.depositPaid = depositPaid
        if (reservationExpiresAt !== undefined) data.reservationExpiresAt = reservationExpiresAt
        if (negotiatedAmount !== undefined) data.negotiatedAmount = negotiatedAmount
        if (freightQuoteAmount !== undefined) data.freightQuoteAmount = freightQuoteAmount
        if (freightNotes !== undefined) data.freightNotes = freightNotes

        if (Object.keys(data).length === 0) {
          return invalidArgsResult('Provide at least one order field to update.')
        }

        try {
          const updated = await payload.update({
            collection: 'orders',
            id,
            data: data as Partial<Order>,
            depth: 2,
            user,
            overrideAccess: false,
          })

          return jsonToolResult(serializeOrderDetail(updated))
        } catch (error) {
          return errorToolResult(error, 'Failed to update order details.')
        }
      },
    ),
  )

  server.registerTool(
    'expire_stale_reservations',
    {
      description:
        '[scope: orders:approve] SENSITIVE WRITE: Cancel unpaid orders whose reservation expiration timestamp has passed and restore reserved stock.',
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
      inputSchema: {},
    },
    withAuditLog('expire_stale_reservations', async () => {
      const denied = requireScope(scopes, 'orders:approve')
      if (denied) return denied

      try {
        const result = await expireStaleReservations(payload)
        return jsonToolResult(result)
      } catch (error) {
        return errorToolResult(error, 'Failed to expire stale reservations.')
      }
    }),
  )

  // Auction management
  const auctionAccess = { collection: 'auctions', depth: 0, user, overrideAccess: false } as const
  const auctionId = z.number().int().positive().describe('Auction ID from list_auctions')
  const auctionTime = z.iso.datetime({ offset: true }).describe('ISO 8601 timestamp with timezone')
  const bidAmount = z.number().int().positive().max(1_000_000_000).describe('BRL centavos')
  const auctionWrite = {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  }

  server.registerTool(
    'create_auction',
    {
      description:
        '[scope: products:write] SENSITIVE WRITE: Schedule an auction for a published, available product with inventory 1, no variants or shared herd. This disables direct sales. Use a start time at or before now to open immediately and a future end time. Confirm terms with the admin first.',
      annotations: auctionWrite,
      inputSchema: {
        productId: z.number().int().positive(),
        startsAt: auctionTime,
        endsAt: auctionTime,
        openingBid: bidAmount,
        increment: bidAmount,
      },
    },
    withAuditLog('create_auction', async ({ productId, ...terms }) => {
      const denied = requireScope(scopes, 'products:write')
      if (denied) return denied
      try {
        const auction = await payload.create({
          ...auctionAccess,
          data: { product: productId, ...terms, status: 'scheduled' },
        })
        return jsonToolResult(auction)
      } catch (error) {
        return errorToolResult(error, 'Failed to create auction.')
      }
    }),
  )

  server.registerTool(
    'update_auction',
    {
      description:
        '[scope: products:write] Change dates or bid terms before the auction opens. Supply at least one change. Amounts are in BRL centavos.',
      annotations: { ...auctionWrite, idempotentHint: true },
      inputSchema: {
        id: auctionId,
        startsAt: auctionTime.optional(),
        endsAt: auctionTime.optional(),
        openingBid: bidAmount.optional(),
        increment: bidAmount.optional(),
      },
    },
    withAuditLog('update_auction', async ({ id, ...data }) => {
      const denied = requireScope(scopes, 'products:write')
      if (denied) return denied
      try {
        if (!Object.keys(data).length)
          throw new APIError('Supply at least one auction change.', 400)
        return jsonToolResult(await payload.update({ ...auctionAccess, id, data }))
      } catch (error) {
        return errorToolResult(error, 'Failed to update auction.')
      }
    }),
  )

  server.registerTool(
    'cancel_auction',
    {
      description:
        '[scope: products:write] SENSITIVE WRITE: Cancel a scheduled or open auction with a public reason. The item stays auction-only. Confirm cancellation with the admin first.',
      annotations: { ...auctionWrite, destructiveHint: true },
      inputSchema: {
        id: auctionId,
        cancelReason: z.string().trim().min(1).max(240).describe('Public cancellation reason'),
      },
    },
    withAuditLog('cancel_auction', async ({ id, cancelReason }) => {
      const denied = requireScope(scopes, 'products:write')
      if (denied) return denied
      try {
        return jsonToolResult(
          await payload.update({ ...auctionAccess, id, data: { cancelReason } }),
        )
      } catch (error) {
        return errorToolResult(error, 'Failed to cancel auction.')
      }
    }),
  )

  server.registerTool(
    'settle_auction',
    {
      description:
        '[scope: orders:approve] SENSITIVE WRITE: Settle one ended auction and create the winning order if there are bids. Returns current status and order ID. Early calls leave the auction scheduled.',
      annotations: { ...auctionWrite, destructiveHint: true, idempotentHint: true },
      inputSchema: { id: auctionId },
    },
    withAuditLog('settle_auction', async ({ id }) => {
      const denied = requireScope(scopes, 'orders:approve')
      if (denied) return denied
      try {
        await settleAuction(payload, id)
        return jsonToolResult(await payload.findByID({ ...auctionAccess, id }))
      } catch (error) {
        return errorToolResult(error, 'Failed to settle auction.')
      }
    }),
  )

  server.registerTool(
    'list_auctions',
    {
      description:
        '[scope: mcp:read] List online livestock auctions with highest bid and bid count. Prices are in BRL centavos.',
      annotations: READ_TOOL_ANNOTATIONS,
      inputSchema: {
        status: z
          .enum(['scheduled', 'sold', 'noBids', 'cancelled'])
          .optional()
          .describe('Filter by auction status'),
        productId: z.number().int().positive().optional().describe('Filter by product ID'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(50)
          .optional()
          .describe('Max docs per page (default 20)'),
        page: z.number().int().min(1).optional().describe('Page number (default 1)'),
      },
    },
    withAuditLog('list_auctions', async ({ status, productId, limit = 20, page = 1 }) => {
      const denied = requireScope(scopes, 'mcp:read')
      if (denied) return denied

      try {
        const conditions: Where[] = []
        if (status) conditions.push({ status: { equals: status } })
        if (productId !== undefined) conditions.push({ product: { equals: productId } })

        const result = await payload.find({
          collection: 'auctions',
          where: conditions.length > 0 ? { and: conditions } : undefined,
          depth: 1,
          limit,
          page,
          sort: '-createdAt',
          user,
          overrideAccess: false,
        })

        const docs = await Promise.all(
          result.docs.map(async (auction) => {
            const [highest, count] = await Promise.all([
              payload.find({
                collection: 'auction-bids',
                where: { auction: { equals: auction.id } },
                sort: '-amount',
                limit: 1,
                depth: 0,
                user,
                overrideAccess: false,
              }),
              payload.count({
                collection: 'auction-bids',
                where: { auction: { equals: auction.id } },
                user,
                overrideAccess: false,
              }),
            ])
            return {
              id: auction.id,
              label: auction.label ?? null,
              product:
                typeof auction.product === 'object' && auction.product !== null
                  ? {
                      id: auction.product.id,
                      title: auction.product.title,
                      slug: auction.product.slug,
                    }
                  : auction.product,
              status: auction.status,
              startsAt: auction.startsAt,
              endsAt: auction.endsAt,
              openingBid: auction.openingBid,
              increment: auction.increment,
              highestBid: highest.docs[0]?.amount ?? null,
              bidCount: count.totalDocs,
              order: extractNumericId(auction.order),
              cancelReason: auction.cancelReason ?? null,
              createdAt: auction.createdAt,
              updatedAt: auction.updatedAt,
            }
          }),
        )

        return jsonToolResult({
          totalDocs: result.totalDocs,
          page: result.page,
          totalPages: result.totalPages,
          docs,
        })
      } catch (error) {
        return errorToolResult(error, 'Failed to list auctions.')
      }
    }),
  )

  server.registerTool(
    'list_auction_approvals',
    {
      description: '[scope: mcp:read] List buyer approval requests for online auctions.',
      annotations: READ_TOOL_ANNOTATIONS,
      inputSchema: {
        status: z
          .enum(['pending', 'approved', 'declined', 'revoked'])
          .optional()
          .describe('Filter by approval status'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(50)
          .optional()
          .describe('Max docs per page (default 20)'),
        page: z.number().int().min(1).optional().describe('Page number (default 1)'),
      },
    },
    withAuditLog('list_auction_approvals', async ({ status, limit = 20, page = 1 }) => {
      const denied = requireScope(scopes, 'mcp:read')
      if (denied) return denied

      try {
        const result = await payload.find({
          collection: 'auction-approvals',
          where: status ? { status: { equals: status } } : undefined,
          depth: 1,
          limit,
          page,
          sort: '-createdAt',
          user,
          overrideAccess: false,
        })

        return jsonToolResult({
          totalDocs: result.totalDocs,
          page: result.page,
          totalPages: result.totalPages,
          docs: result.docs.map((doc) => ({
            id: doc.id,
            label: doc.label ?? null,
            buyer:
              typeof doc.buyer === 'object' && doc.buyer !== null
                ? {
                    id: doc.buyer.id,
                    name: doc.buyer.name ?? null,
                    email: doc.buyer.email,
                  }
                : { id: doc.buyer },
            phone:
              (typeof doc.buyer === 'object' && doc.buyer !== null ? doc.buyer.phone : doc.phone) ??
              null,
            status: doc.status,
            createdAt: doc.createdAt,
            updatedAt: doc.updatedAt,
          })),
        })
      } catch (error) {
        return errorToolResult(error, 'Failed to list auction approvals.')
      }
    }),
  )

  server.registerTool(
    'review_auction_approval',
    {
      description:
        '[scope: orders:approve] SENSITIVE WRITE: Approve, decline, or revoke a buyer auction approval request.',
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      inputSchema: {
        id: z.number().int().positive().describe('Auction approval ID'),
        status: z.enum(['approved', 'declined', 'revoked']).describe('New approval status'),
      },
    },
    withAuditLog('review_auction_approval', async ({ id, status }) => {
      const denied = requireScope(scopes, 'orders:approve')
      if (denied) return denied

      try {
        const updated = await payload.update({
          collection: 'auction-approvals',
          id,
          data: { status },
          depth: 1,
          user,
          overrideAccess: false,
        })
        return jsonToolResult({
          id: updated.id,
          label: updated.label ?? null,
          phone:
            (typeof updated.buyer === 'object' && updated.buyer !== null
              ? updated.buyer.phone
              : updated.phone) ?? null,
          status: updated.status,
          updatedAt: updated.updatedAt,
        })
      } catch (error) {
        return errorToolResult(error, 'Failed to review auction approval.')
      }
    }),
  )

  server.registerTool(
    'settle_due_auctions',
    {
      description:
        '[scope: orders:approve] SENSITIVE WRITE: Settle all ended auctions that are still scheduled and create winning orders.',
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
      inputSchema: {},
    },
    withAuditLog('settle_due_auctions', async () => {
      const denied = requireScope(scopes, 'orders:approve')
      if (denied) return denied

      try {
        const result = await settleDueAuctions(payload)
        return jsonToolResult(result)
      } catch (error) {
        return errorToolResult(error, 'Failed to settle due auctions.')
      }
    }),
  )

  server.registerTool(
    'list_auction_notifications',
    {
      description:
        '[scope: mcp:read] List durable email notifications for auctions and storefront orders with optional status, kind, auction, or order filters.',
      annotations: READ_TOOL_ANNOTATIONS,
      inputSchema: {
        status: z
          .enum(['pending', 'processing', 'sent', 'failed'])
          .optional()
          .describe('Filter by notification status'),
        kind: z
          .enum([
            'outbid',
            'won_buyer',
            'won_farm',
            'approval_requested',
            'approval_decision',
            'order_created_farm',
            'order_created_buyer',
            'order_status_changed',
          ])
          .optional()
          .describe('Filter by notification kind'),
        auctionId: z.number().int().positive().optional().describe('Filter by auction ID'),
        orderId: z.number().int().positive().optional().describe('Filter by order ID'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(50)
          .optional()
          .describe('Max docs per page (default 20)'),
        page: z.number().int().min(1).optional().describe('Page number (default 1)'),
      },
    },
    withAuditLog(
      'list_auction_notifications',
      async ({ status, kind, auctionId, orderId, limit = 20, page = 1 }) => {
        const denied = requireScope(scopes, 'mcp:read')
        if (denied) return denied

        try {
          const conditions: Where[] = []
          if (status) conditions.push({ status: { equals: status } })
          if (kind) conditions.push({ kind: { equals: kind } })
          if (auctionId !== undefined) conditions.push({ auction: { equals: auctionId } })
          if (orderId !== undefined) conditions.push({ order: { equals: orderId } })

          const result = await payload.find({
            collection: 'auction-notifications',
            where: conditions.length > 0 ? { and: conditions } : undefined,
            depth: 0,
            limit,
            page,
            sort: '-updatedAt',
            user,
            overrideAccess: false,
          })

          return jsonToolResult({
            totalDocs: result.totalDocs,
            page: result.page,
            totalPages: result.totalPages,
            docs: result.docs.map((doc) => ({
              id: doc.id,
              kind: doc.kind,
              status: doc.status,
              recipient: doc.recipient,
              subject: doc.subject,
              auction: extractNumericId(doc.auction),
              order: extractNumericId(doc.order),
              buyer: extractNumericId(doc.buyer),
              attempts: doc.attempts,
              maxAttempts: doc.maxAttempts,
              nextAttemptAt: doc.nextAttemptAt,
              sentAt: doc.sentAt ?? null,
              lastError: doc.lastError ?? null,
              createdAt: doc.createdAt,
              updatedAt: doc.updatedAt,
            })),
          })
        } catch (error) {
          return errorToolResult(error, 'Failed to list auction notifications.')
        }
      },
    ),
  )

  server.registerTool(
    'retry_auction_notifications',
    {
      description:
        '[scope: orders:approve] SENSITIVE WRITE: Requeue failed durable email notifications (all failed or specific IDs) and optionally drain the queue immediately.',
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      inputSchema: {
        ids: z
          .array(z.number().int().positive())
          .max(100)
          .optional()
          .describe('Optional notification IDs to retry (defaults to all failed notifications)'),
        processNow: z
          .boolean()
          .optional()
          .describe('Whether to immediately process pending notifications after requeueing (default true)'),
      },
    },
    withAuditLog('retry_auction_notifications', async ({ ids, processNow = true }) => {
      const denied = requireScope(scopes, 'orders:approve')
      if (denied) return denied

      try {
        const requeued = await requeueFailedAuctionNotifications(payload, { ids })
        const processed = processNow
          ? await drainAuctionNotifications(payload)
          : { claimed: 0, sent: 0, retried: 0, failed: 0 }
        return jsonToolResult({ requeued, ...processed })
      } catch (error) {
        return errorToolResult(error, 'Failed to retry auction notifications.')
      }
    }),
  )

  server.registerTool(
    'get_storefront_analytics',
    {
      description:
        '[scope: mcp:read] Fetch Google Analytics 4 storefront metrics (sessions, visitors, funnel events, top animal/pages, and traffic sources) via the GA4 Data API v1.',
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
      inputSchema: {
        days: z
          .number()
          .int()
          .min(1)
          .max(90)
          .optional()
          .describe('Number of days to look back (1-90, default 30).'),
        topLimit: z
          .number()
          .int()
          .min(1)
          .max(25)
          .optional()
          .describe('Maximum number of top pages and traffic sources to return (1-25, default 10).'),
      },
    },
    withAuditLog('get_storefront_analytics', async ({ days, topLimit }) => {
      const denied = requireScope(scopes, 'mcp:read')
      if (denied) return denied

      if (!isGA4DataApiConfigured()) {
        return jsonToolResult({
          configured: false,
          measurementId: getGAMeasurementId() ?? null,
          message:
            'GA4 Data API v1 is not configured yet. Set GA4_PROPERTY_ID and GA4_SERVICE_ACCOUNT_JSON (or GA4_CLIENT_EMAIL + GA4_PRIVATE_KEY) to enable reporting.',
          requiredEnv: ['GA4_PROPERTY_ID', 'GA4_SERVICE_ACCOUNT_JSON'],
        })
      }

      try {
        const summary = await getStorefrontAnalyticsSummary({ days, topLimit })
        return jsonToolResult(summary)
      } catch (error) {
        return errorToolResult(error, 'Failed to fetch GA4 storefront analytics.')
      }
    }),
  )

  return server
}
