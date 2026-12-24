// @vitest-environment node
import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { POST as mcpPost } from '@/app/api/mcp/route'
import { getMcpResourceURL } from '@/lib/auth/options'
import { getBetterAuth } from '@/lib/mcp/auth'
import config from '@/payload.config'

let payload: Payload
let adminUserId: number
let customerUserId: number
let signingPrivateKey: CryptoKey
let signingKid: string
let issuer: string
let resource: string

const createdProductIds: number[] = []
const createdMediaIds: number[] = []
const createdOrderIds: number[] = []
const createdVariantIds: number[] = []
const createdCategoryIds: number[] = []
const createdHerdGroupIds: number[] = []
let tempVariantTypeId: number | null = null
let tempVariantOptionId: number | null = null
let tempFormId: number | null = null
let tempSubmissionId: number | null = null

const ADMIN_EMAIL = 'mcp-server-admin@fazendalermen.com.br'
const CUSTOMER_EMAIL = 'mcp-server-customer@fazendalermen.com.br'

const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='

async function mintAccessToken(overrides: { scope?: string; sub?: string }) {
  const now = Math.floor(Date.now() / 1000)
  return new SignJWT({
    azp: 'mcp-server-test-client',
    scope: overrides.scope ?? 'mcp:read',
  })
    .setProtectedHeader({ alg: 'EdDSA', kid: signingKid, typ: 'at+jwt' })
    .setIssuer(issuer)
    .setAudience(resource)
    .setSubject(overrides.sub ?? String(adminUserId))
    .setIssuedAt(now)
    .setExpirationTime(now + 300)
    .sign(signingPrivateKey)
}

async function rpcCall(token: string, method: string, params: Record<string, unknown> = {}) {
  const req = new Request(resource, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method,
      params,
    }),
  })
  const res = await mcpPost(req)
  const body = (await res.json()) as {
    error?: { code: number; message: string }
    result?: {
      content?: Array<{ text: string; type: string }>
      isError?: boolean
      tools?: Array<{
        annotations?: {
          destructiveHint?: boolean
          idempotentHint?: boolean
          openWorldHint?: boolean
          readOnlyHint?: boolean
        }
        name: string
      }>
    }
  }
  return { status: res.status, body }
}

async function callTool(token: string, name: string, args: Record<string, unknown> = {}) {
  const { status, body } = await rpcCall(token, 'tools/call', {
    name,
    arguments: args,
  })
  const text = body.result?.content?.[0]?.text ?? '{}'
  const parsed = JSON.parse(text) as Record<string, unknown>
  return { status, isError: Boolean(body.result?.isError), parsed, raw: body }
}

describe('Admin MCP server tools', () => {
  beforeAll(async () => {
    const payloadConfig = await config
    payload = await getPayload({ config: payloadConfig })

    const auth = getBetterAuth(payload)
    const authCtx = await auth.$context
    issuer = authCtx.baseURL
    resource = getMcpResourceURL()

    await payload.delete({
      collection: 'users',
      where: { email: { in: [ADMIN_EMAIL, CUSTOMER_EMAIL] } },
      overrideAccess: true,
    })

    const adminDoc = await payload.create({
      collection: 'users',
      data: { email: ADMIN_EMAIL, name: 'MCP Server Admin' },
      overrideAccess: true,
    })
    await payload.update({
      collection: 'users',
      id: adminDoc.id,
      data: { roles: ['admin'] },
      overrideAccess: true,
    })
    adminUserId = adminDoc.id

    const customerDoc = await payload.create({
      collection: 'users',
      data: { email: CUSTOMER_EMAIL, name: 'MCP Server Customer', roles: ['customer'] },
      overrideAccess: true,
    })
    customerUserId = customerDoc.id

    // Seed an already-expired-but-within-grace Ed25519 JWK so Better Auth's signing hook never selects it,
    // while JWKS public-key verification still accepts test tokens signed by this kid.
    const pair = await generateKeyPair('EdDSA', { crv: 'Ed25519', extractable: true })
    signingPrivateKey = pair.privateKey
    const publicJwk = await exportJWK(pair.publicKey)
    const privateJwk = await exportJWK(pair.privateKey)

    const jwksRow = await payload.create({
      collection: 'jwks',
      data: {
        publicKey: JSON.stringify(publicJwk),
        privateKey: JSON.stringify(privateJwk),
        createdAt: '2000-01-01T00:00:00.000Z',
        expiresAt: new Date(Date.now() - 60_000).toISOString(),
      },
      overrideAccess: true,
    })
    signingKid = String(jwksRow.id)
  })

  afterAll(async () => {
    if (!payload) return
    if (tempSubmissionId !== null) {
      await payload
        .delete({ collection: 'form-submissions', id: tempSubmissionId, overrideAccess: true })
        .catch(() => {})
    }
    if (tempFormId !== null) {
      await payload
        .delete({ collection: 'forms', id: tempFormId, overrideAccess: true })
        .catch(() => {})
    }
    for (const id of createdVariantIds) {
      await payload.delete({ collection: 'variants', id, overrideAccess: true }).catch(() => {})
    }
    for (const id of createdOrderIds) {
      await payload.delete({ collection: 'orders', id, overrideAccess: true }).catch(() => {})
    }
    for (const id of createdProductIds) {
      await payload.delete({ collection: 'products', id, overrideAccess: true }).catch(() => {})
    }
    for (const id of createdMediaIds) {
      await payload.delete({ collection: 'media', id, overrideAccess: true }).catch(() => {})
    }
    for (const id of createdCategoryIds) {
      await payload.delete({ collection: 'categories', id, overrideAccess: true }).catch(() => {})
    }
    for (const id of createdHerdGroupIds) {
      await payload.delete({ collection: 'herdGroups', id, overrideAccess: true }).catch(() => {})
    }
    if (tempVariantOptionId !== null) {
      await payload
        .delete({ collection: 'variantOptions', id: tempVariantOptionId, overrideAccess: true })
        .catch(() => {})
    }
    if (tempVariantTypeId !== null) {
      await payload
        .delete({ collection: 'variantTypes', id: tempVariantTypeId, overrideAccess: true })
        .catch(() => {})
    }
    await payload.delete({
      collection: 'users',
      where: { email: { in: [ADMIN_EMAIL, CUSTOMER_EMAIL] } },
      overrideAccess: true,
    })
    if (signingKid) {
      await payload
        .delete({ collection: 'jwks', id: Number(signingKid), overrideAccess: true })
        .catch(() => {})
    }
  })

  it('lists all admin tools with read/write/destructive annotations via tools/list', async () => {
    const token = await mintAccessToken({ scope: 'mcp:read' })
    const { status, body } = await rpcCall(token, 'tools/list')
    expect(status).toBe(200)

    const tools = body.result?.tools ?? []
    const toolNames = tools.map((t) => t.name).sort()
    expect(toolNames).toStrictEqual([
      'cancel_auction',
      'create_auction',
      'create_category',
      'create_herd_group',
      'create_product',
      'create_variant',
      'delete_media',
      'delete_product',
      'delete_variant',
      'expire_stale_reservations',
      'get_media',
      'get_order',
      'get_product',
      'get_store_summary',
      'get_storefront_analytics',
      'list_auction_approvals',
      'list_auction_notifications',
      'list_auctions',
      'list_categories',
      'list_form_submissions',
      'list_herd_groups',
      'list_media',
      'list_orders',
      'list_products',
      'list_variant_types',
      'retry_auction_notifications',
      'review_auction_approval',
      'settle_auction',
      'settle_due_auctions',
      'update_auction',
      'update_category',
      'update_herd_group',
      'update_media',
      'update_order_details',
      'update_order_status',
      'update_product',
      'update_product_gallery',
      'update_variant',
      'upload_media',
    ])

    const byName = new Map(tools.map((t) => [t.name, t]))
    for (const readTool of [
      'list_products',
      'get_product',
      'list_categories',
      'list_variant_types',
      'list_media',
      'get_media',
      'list_herd_groups',
      'list_orders',
      'get_order',
      'list_form_submissions',
      'get_store_summary',
      'list_auctions',
      'list_auction_approvals',
    ]) {
      expect(byName.get(readTool)?.annotations?.readOnlyHint).toBe(true)
      expect(byName.get(readTool)?.annotations?.destructiveHint).toBe(false)
    }

    for (const destructiveTool of [
      'cancel_auction',
      'settle_auction',
      'delete_media',
      'delete_product',
      'delete_variant',
      'update_order_status',
      'expire_stale_reservations',
    ]) {
      expect(byName.get(destructiveTool)?.annotations?.readOnlyHint).toBe(false)
      expect(byName.get(destructiveTool)?.annotations?.destructiveHint).toBe(true)
    }

    expect(byName.get('upload_media')?.annotations?.readOnlyHint).toBe(false)
    expect(byName.get('upload_media')?.annotations?.openWorldHint).toBe(true)
  })

  it('rejects a non-admin customer even with all MCP scopes', async () => {
    const token = await mintAccessToken({
      sub: String(customerUserId),
      scope: 'mcp:read products:write orders:approve',
    })
    const { status } = await rpcCall(token, 'tools/list')
    expect(status).toBe(403)
  })

  it('returns enriched store summary with authenticated admin derived from sub', async () => {
    const token = await mintAccessToken({ scope: 'mcp:read' })
    const { status, isError, parsed } = await callTool(token, 'get_store_summary')
    expect(status).toBe(200)
    expect(isError).toBe(false)

    const admin = parsed.authenticatedAdmin as { id: number; email: string }
    expect(admin.id).toBe(adminUserId)
    expect(admin.email).toBe(ADMIN_EMAIL)
    expect(parsed.grantedScopes).toStrictEqual(['mcp:read'])
    expect(parsed.products).toBeDefined()
    const orders = parsed.orders as Record<string, number>
    expect(typeof orders.inProgress).toBe('number')
    expect(typeof parsed.mediaCount).toBe('number')
    expect(typeof parsed.herdGroupsCount).toBe('number')
    expect(typeof parsed.formSubmissionsCount).toBe('number')
  })

  it('enforces per-tool scopes on write tools including newly added tools', async () => {
    const readOnlyToken = await mintAccessToken({ scope: 'mcp:read' })

    for (const [toolName, args, expectedScope] of [
      [
        'create_auction',
        {
          productId: 1,
          startsAt: '2030-01-01T12:00:00Z',
          endsAt: '2030-01-01T13:00:00Z',
          openingBid: 1000,
          increment: 100,
        },
        'products:write',
      ],
      ['update_auction', { id: 1, increment: 100 }, 'products:write'],
      ['cancel_auction', { id: 1, cancelReason: 'Blocked' }, 'products:write'],
      ['settle_auction', { id: 1 }, 'orders:approve'],
      ['create_product', { title: 'Should Fail' }, 'products:write'],
      ['upload_media', { alt: 'Blocked', base64: TINY_PNG_BASE64 }, 'products:write'],
      [
        'update_product_gallery',
        { productId: 1, mode: 'append', items: [{ mediaId: 1 }] },
        'products:write',
      ],
      ['delete_product', { id: 1 }, 'products:write'],
      ['create_herd_group', { name: 'Blocked Herd', totalHeads: 1 }, 'products:write'],
      ['update_order_status', { id: 999999, status: 'processing' }, 'orders:approve'],
      ['update_order_details', { id: 999999, depositPaid: true }, 'orders:approve'],
      ['expire_stale_reservations', {}, 'orders:approve'],
    ] as const) {
      const res = await callTool(readOnlyToken, toolName, args)
      expect(res.status).toBe(200)
      expect(res.isError).toBe(true)
      expect(res.parsed.error).toBe('insufficient_scope')
      expect(res.parsed.requiredScope).toBe(expectedScope)
    }

    const productsOnlyToken = await mintAccessToken({ scope: 'mcp:read products:write' })
    const detailsDenied = await callTool(productsOnlyToken, 'update_order_details', {
      id: 999999,
      depositPaid: true,
    })
    expect(detailsDenied.isError).toBe(true)
    expect(detailsDenied.parsed.requiredScope).toBe('orders:approve')

    const expireDenied = await callTool(productsOnlyToken, 'expire_stale_reservations', {})
    expect(expireDenied.isError).toBe(true)
    expect(expireDenied.parsed.requiredScope).toBe('orders:approve')
  })

  it('supports uploading media, attaching to a draft product without publishing, gallery management, and media CRUD', async () => {
    const token = await mintAccessToken({ scope: 'mcp:read products:write' })

    const createdProduct = await callTool(token, 'create_product', {
      title: 'Carneiro MCP Foto Draft',
      description: 'Primeiro parágrafo.\n\nSegundo parágrafo.',
      priceInBRL: 450000,
      inventory: 2,
      livestock: {
        breed: 'texel',
        affix: 'REAL',
        tattoo: 'MCP-IMG-01',
      },
      status: 'draft',
    })
    expect(createdProduct.isError).toBe(false)
    const productId = createdProduct.parsed.id as number
    createdProductIds.push(productId)

    // Upload first image and attach to draft product
    const upload1 = await callTool(token, 'upload_media', {
      alt: 'Foto principal carneiro MCP',
      base64: TINY_PNG_BASE64,
      mimeType: 'image/png',
      filename: 'carneiro-principal.png',
      caption: 'Legenda inicial',
      attachToProductId: productId,
      setAsMetaImage: true,
    })
    expect(upload1.isError, JSON.stringify(upload1.parsed)).toBe(false)
    const media1 = upload1.parsed.media as { id: number; alt: string; url: string }
    const attached = upload1.parsed.attachedProduct as {
      id: number
      status: string
      galleryCount: number
    }
    createdMediaIds.push(media1.id)
    expect(media1.alt).toBe('Foto principal carneiro MCP')
    expect(attached.id).toBe(productId)
    expect(attached.status).toBe('draft')
    expect(attached.galleryCount).toBe(1)

    // Upload second standalone image
    const upload2 = await callTool(token, 'upload_media', {
      alt: 'Foto secundaria carneiro MCP',
      base64: `data:image/png;base64,${TINY_PNG_BASE64}`,
      filename: 'carneiro-secundaria.png',
    })
    expect(upload2.isError).toBe(false)
    const media2 = upload2.parsed.media as { id: number }
    createdMediaIds.push(media2.id)

    // List and get media
    const mediaList = await callTool(token, 'list_media', {
      search: 'carneiro MCP',
      mimeTypePrefix: 'image/',
    })
    expect(mediaList.isError).toBe(false)
    expect((mediaList.parsed.docs as Array<{ id: number }>).some((d) => d.id === media1.id)).toBe(
      true,
    )

    const fetchedMedia = await callTool(token, 'get_media', { id: media1.id })
    expect(fetchedMedia.isError).toBe(false)
    expect(fetchedMedia.parsed.captionText).toBe('Legenda inicial')

    // Update media alt & caption
    const updatedMedia = await callTool(token, 'update_media', {
      id: media1.id,
      alt: 'Foto principal atualizada MCP',
      caption: 'Nova legenda',
    })
    expect(updatedMedia.isError).toBe(false)
    expect(updatedMedia.parsed.alt).toBe('Foto principal atualizada MCP')
    expect(updatedMedia.parsed.captionText).toBe('Nova legenda')

    // Prepend second image via update_product_gallery
    const prepended = await callTool(token, 'update_product_gallery', {
      productId,
      mode: 'prepend',
      items: [{ mediaId: media2.id }],
    })
    expect(prepended.isError).toBe(false)
    expect(prepended.parsed.status).toBe('draft')
    const galleryAfterPrepend = prepended.parsed.gallery as Array<{ image: { id: number } }>
    expect(galleryAfterPrepend.map((g) => g.image.id)).toStrictEqual([media2.id, media1.id])

    // Remove second image via update_product_gallery
    const removed = await callTool(token, 'update_product_gallery', {
      productId,
      mode: 'remove',
      items: [{ mediaId: media2.id }],
    })
    expect(removed.isError).toBe(false)
    expect(
      (removed.parsed.gallery as Array<{ image: { id: number } }>).map((g) => g.image.id),
    ).toStrictEqual([media1.id])

    // Verify get_product includes descriptionText, gallery, and meta image
    const fetchedProduct = await callTool(token, 'get_product', { id: productId })
    expect(fetchedProduct.isError).toBe(false)
    expect(fetchedProduct.parsed.descriptionText).toBe('Primeiro parágrafo.\n\nSegundo parágrafo.')
    expect((fetchedProduct.parsed.meta as { image: { id: number } }).image.id).toBe(media1.id)

    // Delete standalone media2
    const deletedMedia = await callTool(token, 'delete_media', { id: media2.id })
    expect(deletedMedia.isError).toBe(false)
    expect(deletedMedia.parsed.deleted).toBe(true)
  })

  it('supports categories, herd groups, variants, product publish/delete, and form submissions', async () => {
    const token = await mintAccessToken({ scope: 'mcp:read products:write' })

    const cat = await callTool(token, 'create_category', {
      title: 'Categoria MCP Teste',
      slug: `categoria-mcp-${Date.now()}`,
    })
    expect(cat.isError).toBe(false)
    const categoryId = cat.parsed.id as number
    createdCategoryIds.push(categoryId)

    const catUpdated = await callTool(token, 'update_category', {
      id: categoryId,
      title: 'Categoria MCP Atualizada',
    })
    expect(catUpdated.isError).toBe(false)
    expect(catUpdated.parsed.title).toBe('Categoria MCP Atualizada')

    const herd = await callTool(token, 'create_herd_group', {
      name: 'Rebanho MCP Teste',
      totalHeads: 20,
      notes: 'Notas iniciais',
    })
    expect(herd.isError).toBe(false)
    const herdId = herd.parsed.id as number
    createdHerdGroupIds.push(herdId)

    const herdUpdated = await callTool(token, 'update_herd_group', {
      id: herdId,
      totalHeads: 25,
    })
    expect(herdUpdated.isError).toBe(false)
    expect(herdUpdated.parsed.totalHeads).toBe(25)

    const herdList = await callTool(token, 'list_herd_groups', {})
    expect(herdList.isError).toBe(false)
    expect((herdList.parsed.docs as Array<{ id: number }>).some((d) => d.id === herdId)).toBe(true)

    const variantType = await payload.create({
      collection: 'variantTypes',
      data: { name: `mcp_type_${Date.now()}`, label: 'Modalidade MCP' },
      overrideAccess: true,
    })
    tempVariantTypeId = variantType.id

    const variantOption = await payload.create({
      collection: 'variantOptions',
      data: {
        label: 'Lote MCP',
        value: `lote-mcp-${Date.now()}`,
        variantType: variantType.id,
      },
      overrideAccess: true,
    })
    tempVariantOptionId = variantOption.id

    const variantTypesRes = await callTool(token, 'list_variant_types', {})
    expect(variantTypesRes.isError).toBe(false)
    expect(
      (variantTypesRes.parsed.docs as Array<{ id: number }>).some((t) => t.id === variantType.id),
    ).toBe(true)

    const productRes = await callTool(token, 'create_product', {
      title: 'Lote MCP Completo',
      categories: [categoryId],
      herdGroup: herdId,
      headCount: 2,
      enableVariants: true,
      variantTypes: [variantType.id],
      priceInBRL: 320000,
      inventory: 5,
      status: 'draft',
    })
    expect(productRes.isError).toBe(false)
    const productId = productRes.parsed.id as number
    createdProductIds.push(productId)

    const variantRes = await callTool(token, 'create_variant', {
      productId,
      optionIds: [variantOption.id],
      title: 'Lote 5 cabeças MCP',
      priceInBRL: 1500000,
      inventory: 3,
      headCount: 5,
      status: 'draft',
    })
    expect(variantRes.isError).toBe(false)
    const variantId = variantRes.parsed.id as number
    createdVariantIds.push(variantId)
    expect(variantRes.parsed.headCount).toBe(5)

    const variantUpdated = await callTool(token, 'update_variant', {
      id: variantId,
      inventory: 4,
      headCount: 6,
    })
    expect(variantUpdated.isError).toBe(false)
    expect(variantUpdated.parsed.inventory).toBe(4)
    expect(variantUpdated.parsed.headCount).toBe(6)
    expect(variantUpdated.parsed.status).toBe('draft')

    const variantDeleted = await callTool(token, 'delete_variant', { id: variantId })
    expect(variantDeleted.isError).toBe(false)
    expect(variantDeleted.parsed.deleted).toBe(true)

    const productDeleted = await callTool(token, 'delete_product', { id: productId })
    expect(productDeleted.isError).toBe(false)
    expect(productDeleted.parsed.deleted).toBe(true)

    const form = await payload.create({
      collection: 'forms',
      data: {
        title: `Formulário MCP ${Date.now()}`,
        confirmationMessage: {
          root: {
            type: 'root',
            children: [
              {
                type: 'paragraph',
                children: [
                  {
                    type: 'text',
                    detail: 0,
                    format: 0,
                    mode: 'normal',
                    style: '',
                    text: 'Obrigado!',
                    version: 1,
                  },
                ],
                direction: 'ltr',
                format: '',
                indent: 0,
                textFormat: 0,
                version: 1,
              },
            ],
            direction: 'ltr',
            format: '',
            indent: 0,
            version: 1,
          },
        },
      },
      overrideAccess: true,
    })
    tempFormId = form.id

    const submission = await payload.create({
      collection: 'form-submissions',
      data: {
        form: form.id,
        submissionData: [{ field: 'email', value: 'lead-mcp@example.com' }],
      },
      overrideAccess: true,
    })
    tempSubmissionId = submission.id

    const submissionsRes = await callTool(token, 'list_form_submissions', { formId: form.id })
    expect(submissionsRes.isError).toBe(false)
    const subDocs = submissionsRes.parsed.docs as Array<{ id: number }>
    expect(subDocs.some((d) => d.id === submission.id)).toBe(true)
  })

  it('supports order lifecycle, update_order_details, expire_stale_reservations, and audit logs', async () => {
    const order = await payload.create({
      collection: 'orders',
      data: {
        buyerName: 'Comprador MCP Teste',
        buyerPhone: '5551999999999',
        customerEmail: 'comprador-mcp@example.com',
        amount: 490000,
        currency: 'BRL',
        status: 'pending',
        checkoutKey: `mcp-test-${Date.now()}`,
      },
      overrideAccess: true,
    })
    createdOrderIds.push(order.id)

    const staleOrder = await payload.create({
      collection: 'orders',
      data: {
        buyerName: 'Reserva Expirada MCP',
        customerEmail: 'expirada-mcp@example.com',
        amount: 200000,
        currency: 'BRL',
        status: 'reserved',
        depositPaid: false,
        reservationExpiresAt: new Date(Date.now() - 60_000).toISOString(),
        checkoutKey: `mcp-stale-${Date.now()}`,
      },
      overrideAccess: true,
    })
    createdOrderIds.push(staleOrder.id)

    const token = await mintAccessToken({ scope: 'mcp:read orders:approve' })

    const updatedDetails = await callTool(token, 'update_order_details', {
      id: order.id,
      depositAmount: 100000,
      depositPaid: true,
      negotiatedAmount: 470000,
      freightQuoteAmount: 35000,
      freightNotes: 'Frete combinado via transportadora.',
    })
    expect(updatedDetails.isError).toBe(false)
    expect(updatedDetails.parsed.depositAmount).toBe(100000)
    expect(updatedDetails.parsed.depositPaid).toBe(true)
    expect(updatedDetails.parsed.negotiatedAmount).toBe(470000)
    expect(updatedDetails.parsed.freightQuoteAmount).toBe(35000)
    expect(updatedDetails.parsed.freightNotes).toBe('Frete combinado via transportadora.')
    expect(updatedDetails.parsed.accessToken).toBeUndefined()
    expect(updatedDetails.parsed.checkoutKey).toBeUndefined()

    const expired = await callTool(token, 'expire_stale_reservations', {})
    expect(expired.isError).toBe(false)
    expect(expired.parsed.orderIds as number[]).toContain(staleOrder.id)

    const staleAfter = await callTool(token, 'get_order', { id: staleOrder.id })
    expect(staleAfter.parsed.status).toBe('cancelled')

    // Invalid direct transition pending -> completed must be rejected by orders beforeChange hook
    const invalidTransition = await callTool(token, 'update_order_status', {
      id: order.id,
      status: 'completed',
    })
    expect(invalidTransition.isError).toBe(true)

    const infoSpy = vi.spyOn(payload.logger, 'info')
    try {
      const approved = await callTool(token, 'update_order_status', {
        id: order.id,
        status: 'processing',
      })
      expect(approved.isError).toBe(false)
      expect(approved.parsed.status).toBe('processing')
      expect(infoSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          event: 'mcp.tool_call',
          adminId: adminUserId,
          tool: 'update_order_status',
          outcome: 'ok',
        }),
        'MCP tool executed',
      )
    } finally {
      infoSpy.mockRestore()
    }

    const completed = await callTool(token, 'update_order_status', {
      id: order.id,
      status: 'completed',
    })
    expect(completed.isError).toBe(false)
    expect(completed.parsed.status).toBe('completed')
  })

  it('lists and retries durable notifications via MCP with proper scopes', async () => {
    const order = await payload.create({
      collection: 'orders',
      data: {
        buyerName: 'Comprador Notificação MCP',
        customerEmail: 'notif-mcp@example.com',
        amount: 320000,
        currency: 'BRL',
        status: 'pending',
        checkoutKey: `mcp-notif-${Date.now()}`,
      },
      overrideAccess: true,
    })
    createdOrderIds.push(order.id)

    const notification = await payload.create({
      collection: 'auction-notifications',
      overrideAccess: true,
      context: { auctionNotificationWorker: true },
      data: {
        dedupeKey: `mcp-test-failed:${order.id}:${Date.now()}`,
        kind: 'order_created_buyer',
        status: 'failed',
        recipient: 'notif-mcp@example.com',
        subject: `Falha MCP Pedido #${order.id}`,
        body: 'Mensagem de teste MCP.',
        order: order.id,
        attempts: 5,
        maxAttempts: 5,
        nextAttemptAt: new Date().toISOString(),
        lastError: 'Simulated permanent failure',
      },
    })

    const noReadToken = await mintAccessToken({
      sub: String(adminUserId),
      scope: 'products:write',
    })
    const listDenied = await callTool(noReadToken, 'list_auction_notifications', {
      orderId: order.id,
    })
    expect(listDenied.status).toBe(403)

    const readToken = await mintAccessToken({
      sub: String(adminUserId),
      scope: 'mcp:read',
    })
    const listRes = await callTool(readToken, 'list_auction_notifications', {
      status: 'failed',
      kind: 'order_created_buyer',
      orderId: order.id,
    })
    expect(listRes.isError).toBe(false)
    const docs = listRes.parsed.docs as Array<{
      id: number
      status: string
      kind: string
      order: number | null
      lastError: string | null
    }>
    expect(docs).toHaveLength(1)
    expect(docs[0]).toMatchObject({
      id: notification.id,
      status: 'failed',
      kind: 'order_created_buyer',
      order: order.id,
      lastError: 'Simulated permanent failure',
    })

    const retryDenied = await callTool(readToken, 'retry_auction_notifications', {
      ids: [notification.id],
      processNow: false,
    })
    expect(retryDenied.isError).toBe(true)
    expect(retryDenied.parsed.error).toBe('insufficient_scope')

    const approveToken = await mintAccessToken({
      sub: String(adminUserId),
      scope: 'mcp:read orders:approve',
    })
    const infoSpy = vi.spyOn(payload.logger, 'info')
    try {
      const retryRes = await callTool(approveToken, 'retry_auction_notifications', {
        ids: [notification.id],
        processNow: false,
      })
      expect(retryRes.isError).toBe(false)
      expect(retryRes.parsed).toMatchObject({
        requeued: 1,
        claimed: 0,
        sent: 0,
        retried: 0,
        failed: 0,
      })
      expect(infoSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          event: 'mcp.tool_call',
          adminId: adminUserId,
          tool: 'retry_auction_notifications',
          outcome: 'ok',
        }),
        'MCP tool executed',
      )
    } finally {
      infoSpy.mockRestore()
    }

    const updated = await payload.findByID({
      collection: 'auction-notifications',
      id: notification.id,
      overrideAccess: true,
    })
    expect(updated.status).toBe('pending')
    expect(updated.attempts).toBe(0)
    expect(updated.lastError ?? null).toBeNull()
  })

  it('returns unconfigured metadata from get_storefront_analytics with mcp:read scope', async () => {
    const gaEnvKeys = [
      'GA4_PROPERTY_ID',
      'GA4_SERVICE_ACCOUNT_JSON',
      'GA4_CLIENT_EMAIL',
      'GA4_PRIVATE_KEY',
    ] as const
    const savedEnv = new Map<string, string | undefined>()
    for (const key of gaEnvKeys) {
      savedEnv.set(key, process.env[key])
      delete process.env[key]
    }

    try {
      const readToken = await mintAccessToken({ sub: String(adminUserId), scope: 'mcp:read' })
      const analytics = await callTool(readToken, 'get_storefront_analytics', { days: 7 })
      expect(analytics.isError).toBe(false)
      expect(analytics.parsed.configured).toBe(false)
      expect(analytics.parsed.requiredEnv).toStrictEqual([
        'GA4_PROPERTY_ID',
        'GA4_SERVICE_ACCOUNT_JSON',
      ])

      const noReadToken = await mintAccessToken({
        sub: String(adminUserId),
        scope: 'products:write',
      })
      const denied = await callTool(noReadToken, 'get_storefront_analytics', { days: 7 })
      expect(denied.status).toBe(403)
    } finally {
      for (const key of gaEnvKeys) {
        const value = savedEnv.get(key)
        if (value === undefined) {
          delete process.env[key]
        } else {
          process.env[key] = value
        }
      }
    }
  })
})
