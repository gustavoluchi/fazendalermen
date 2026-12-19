import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { APIError, type RequiredDataFromCollectionSlug, type Where } from 'payload'
import { z } from 'zod'

import type { McpScope } from '@/lib/auth/options'
import { AVAILABILITY_VALUES, PREGNANCY_VALUES, SEX_VALUES } from '@/lib/livestock'
import type { McpAuthenticatedContext } from '@/lib/mcp/auth'
import { ORDER_STATUS_VALUES } from '@/lib/orderStatus'
import type { Category, Order, Product, Variant } from '@/payload-types'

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

function serializeCategoryRef(cat: number | Category) {
  if (typeof cat === 'object' && cat !== null) {
    return { id: cat.id, title: cat.title, slug: cat.slug }
  }
  return { id: cat }
}

function serializeProductSummary(doc: Product) {
  return {
    id: doc.id,
    title: doc.title,
    slug: doc.slug,
    status: doc._status ?? null,
    priceInBRL: doc.priceInBRL ?? null,
    priceInBRLFormatted: formatBRLFromCents(doc.priceInBRL),
    priceInBRLEnabled: doc.priceInBRLEnabled ?? false,
    inventory: doc.inventory ?? null,
    availability: doc.availability ?? 'available',
    featured: doc.featured ?? false,
    negotiablePrice: doc.negotiablePrice ?? false,
    soldAt: doc.soldAt ?? null,
    enableVariants: doc.enableVariants ?? false,
    livestock: doc.livestock ?? null,
    categories: (doc.categories ?? []).map(serializeCategoryRef),
    updatedAt: doc.updatedAt,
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
    depositAmount: order.depositAmount ?? null,
    depositPaid: order.depositPaid ?? false,
    reservationExpiresAt: order.reservationExpiresAt ?? null,
    negotiatedAmount: order.negotiatedAmount ?? null,
    freightQuoteAmount: order.freightQuoteAmount ?? null,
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
      async ({ search, status, breed, categoryId, limit = 20, page = 1 }) => {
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
        '[scope: mcp:read] Fetch a single product (including drafts) and its variants by ID or slug. Prices are in BRL centavos.',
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
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                error: 'invalid_arguments',
                message: 'Provide either "id" or "slug".',
              }),
            },
          ],
        }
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
          meta: product.meta ?? null,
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
    'get_store_summary',
    {
      description:
        '[scope: mcp:read] Return aggregate counts of products and orders by status, plus the authenticated admin context.',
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
          completedOrders,
          cancelledOrders,
          refundedOrders,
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
            completed: completedOrders.totalDocs,
            cancelled: cancelledOrders.totalDocs,
            refunded: refundedOrders.totalDocs,
          },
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
  // Product write tools (scope: products:write)
  // -------------------------------------------------------------------------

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
        categories: z.array(z.number().int().positive()).optional().describe('Category IDs'),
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
        priceInBRL,
        priceInBRLEnabled,
        inventory,
        availability,
        featured,
        negotiablePrice,
        categories,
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
          if (categories !== undefined) data.categories = categories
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
        '[scope: products:write] Update an existing product by ID. Livestock fields are merged with existing values. Setting status to "published" makes the product publicly visible on the storefront. priceInBRL is in BRL centavos.',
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
        featured: z.boolean().optional().describe('Whether the animal is featured'),
        negotiablePrice: z.boolean().optional().describe('Whether the price is negotiable'),
        categories: z.array(z.number().int().positive()).optional().describe('Category IDs'),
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
        priceInBRL,
        priceInBRLEnabled,
        inventory,
        availability,
        featured,
        negotiablePrice,
        categories,
        livestock,
        status,
      }) => {
        const denied = requireScope(scopes, 'products:write')
        if (denied) return denied

        try {
          const data: Record<string, unknown> = {}

          if (title !== undefined) data.title = title
          if (slug !== undefined) data.slug = slug
          if (priceInBRL !== undefined) data.priceInBRL = priceInBRL
          if (priceInBRLEnabled !== undefined) data.priceInBRLEnabled = priceInBRLEnabled
          if (inventory !== undefined) data.inventory = inventory
          if (availability !== undefined) data.availability = availability
          if (featured !== undefined) data.featured = featured
          if (negotiablePrice !== undefined) data.negotiablePrice = negotiablePrice
          if (categories !== undefined) data.categories = categories
          if (status !== undefined) data._status = status

          if (livestock !== undefined) {
            const existing = await payload.findByID({
              collection: 'products',
              id,
              draft: true,
              depth: 0,
              user,
              overrideAccess: false,
            })
            data.livestock = {
              ...(existing.livestock ?? {}),
              ...livestock,
            }
          }

          const updated = await payload.update({
            collection: 'products',
            id,
            draft: status === 'draft' ? true : undefined,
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
    'update_variant',
    {
      description:
        '[scope: products:write] Update a product variant inventory, BRL price (centavos), or status by variant ID. Setting status to "published" makes the variant publicly visible on the storefront.',
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      inputSchema: {
        id: z.number().int().positive().describe('Variant ID to update'),
        inventory: z.number().int().nonnegative().optional().describe('Updated stock quantity'),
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
      async ({ id, inventory, priceInBRL, priceInBRLEnabled, status }) => {
        const denied = requireScope(scopes, 'products:write')
        if (denied) return denied

        try {
          const data: Record<string, unknown> = {}
          if (inventory !== undefined) data.inventory = inventory
          if (priceInBRL !== undefined) data.priceInBRL = priceInBRL
          if (priceInBRLEnabled !== undefined) data.priceInBRLEnabled = priceInBRLEnabled
          if (status !== undefined) data._status = status

          const updated = await payload.update({
            collection: 'variants',
            id,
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
          user,
          overrideAccess: false,
        })

        return jsonToolResult(serializeOrderDetail(updated))
      } catch (error) {
        return errorToolResult(error, 'Failed to update order status.')
      }
    }),
  )

  return server
}
