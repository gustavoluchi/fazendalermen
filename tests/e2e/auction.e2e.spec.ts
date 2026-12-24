import { sql } from '@payloadcms/db-postgres'
import { expect, test } from '@playwright/test'
import { getPayload } from 'payload'

import { placeBid, requestApproval, settleAuction } from '../../src/lib/auctions/service'
import { auctionTransaction, transactionSession } from '../../src/lib/auctions/transaction'
import { getBetterAuth } from '../../src/lib/mcp/auth'
import config from '../../src/payload.config'
import { login } from '../helpers/login'
import { cleanupTestUser, seedTestUser, testUser } from '../helpers/seedUser'

test.describe.configure({ mode: 'serial' })

async function createLot(slug: string) {
  const payload = await getPayload({ config })
  const product = await payload.create({
    collection: 'products',
    data: {
      title: 'Lote de leilão E2E',
      slug,
      _status: 'published',
      inventory: 1,
      availability: 'available',
      priceInBRLEnabled: true,
      priceInBRL: 90_000,
    },
  })
  const cart = await payload.create({
    collection: 'carts',
    data: { currency: 'BRL', items: [{ product: product.id, quantity: 1 }] },
  })
  const auction = await payload.create({
    collection: 'auctions',
    data: {
      product: product.id,
      status: 'scheduled',
      startsAt: new Date(Date.now() - 30_000).toISOString(),
      endsAt: new Date(Date.now() + 15 * 60_000).toISOString(),
      openingBid: 100_000,
      increment: 5_000,
    },
  })
  return { payload, product, auction, cart }
}

async function deadline(id: number, offset: number) {
  const payload = await getPayload({ config })
  await auctionTransaction(payload, async (req) => {
    const db = await transactionSession(payload, req.transactionID)
    await db.execute(
      sql`UPDATE auctions SET ends_at = ${new Date(Date.now() + offset).toISOString()} WHERE id = ${id}`,
    )
  })
}

test('requests approval on mobile, bids after farm approval and opens the winning order', async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000)
  const slug = `lote-leilao-${crypto.randomUUID()}`
  const { payload, product, auction } = await createLot(slug)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`/produtos/${slug}`)
  await expect(page.getByRole('link', { name: 'Falar no WhatsApp' })).toBeVisible()
  await page.getByRole('link', { name: 'Solicitar aprovação para dar lances' }).click()
  await page.getByRole('link', { name: 'Criar conta' }).click()
  await page.getByLabel('Nome').fill('Comprador Leilão')
  const email = `${slug}@example.com`
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Nova senha', { exact: true }).fill('Lote-Teste-2026')
  await page.getByLabel('Confirmar senha').fill('Lote-Teste-2026')
  await page.getByRole('button', { name: 'Criar conta', exact: true }).click()
  await expect(page.getByText('Confirme seu e-mail', { exact: true })).toBeVisible()
  const buyer = (await payload.find({ collection: 'users', where: { email: { equals: email } } }))
    .docs[0]
  if (process.env.MAILPIT_URL) {
    const mailbox = process.env.MAILPIT_URL
    const messages = async () =>
      (
        await (
          await page.request.get(`${mailbox}/api/v1/search?query=to:${encodeURIComponent(email)}`)
        ).json()
      ).messages
    // biome-ignore lint/suspicious/noConditionalExpect: SMTP delivery is checked when a local inbox is configured.
    await expect(async () => {
      if (!(await messages()).length) throw new Error('Verification email has not arrived')
    }).toPass({ timeout: 10_000 })
    const message = await (
      await page.request.get(`${mailbox}/api/v1/message/${(await messages())[0].ID}`)
    ).json()
    const verify = String(message.Text).match(/https?:\/\/[^\s]+\/api\/auth\/verify-email[^\s]+/)
    if (!verify) throw new Error('Verification message has no link')
    await page.goto(verify[0])
    await page.getByRole('link', { name: 'Continuar habilitação para leilões' }).click()
  } else {
    await payload.update({ collection: 'users', id: buyer.id, data: { emailVerified: true } })
    await page.reload()
  }
  await page.getByLabel('Número de WhatsApp com DDD').fill('(51) 99999-1234')
  await page.getByRole('button', { name: 'Enviar solicitação' }).click()
  await expect(page.getByText('Sua solicitação está em análise.')).toBeVisible()
  const api = page.request
  const bidData = {
    action: 'bid',
    auction: auction.id,
    amount: 105_000,
    nonce: crypto.randomUUID(),
  }
  expect((await api.post('/api/auction-action', { data: bidData })).status()).toBe(403)
  const approval = (
    await payload.find({ collection: 'auction-approvals', where: { buyer: { equals: buyer.id } } })
  ).docs[0]

  // Create and approve a second buyer to compete on the same lot
  const rivalEmail = `rival-${slug}@example.com`
  const rivalContext = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const rivalPage = await rivalContext.newPage()

  await seedTestUser()
  const admin = await browser.newPage()
  try {
    await rivalPage.goto(`/habilitacao-leilao?lote=${encodeURIComponent(slug)}`)
    await rivalPage.getByRole('link', { name: 'Criar conta' }).click()
    await rivalPage.getByLabel('Nome').fill('Segundo Comprador')
    await rivalPage.getByLabel('E-mail').fill(rivalEmail)
    await rivalPage.getByLabel('Nova senha', { exact: true }).fill('Lote-Teste-2026')
    await rivalPage.getByLabel('Confirmar senha').fill('Lote-Teste-2026')
    await rivalPage.getByRole('button', { name: 'Criar conta', exact: true }).click()
    await expect(rivalPage.getByText('Confirme seu e-mail', { exact: true })).toBeVisible()
    const rivalUser = (
      await payload.find({ collection: 'users', where: { email: { equals: rivalEmail } } })
    ).docs[0]
    await payload.update({ collection: 'users', id: rivalUser.id, data: { emailVerified: true } })
    await rivalPage.reload()
    await rivalPage.getByLabel('Número de WhatsApp com DDD').fill('(51) 98888-5678')
    await rivalPage.getByRole('button', { name: 'Enviar solicitação' }).click()
    await expect(rivalPage.getByText('Sua solicitação está em análise.')).toBeVisible()
    const rivalApproval = (
      await payload.find({
        collection: 'auction-approvals',
        where: { buyer: { equals: rivalUser.id } },
      })
    ).docs[0]

    await login({ page: admin, user: testUser })
    const review = await admin.request.patch(`/api/auction-approvals/${approval.id}`, {
      data: { status: 'approved' },
    })
    expect(review.ok(), await review.text()).toBeTruthy()
    const rivalReview = await admin.request.patch(`/api/auction-approvals/${rivalApproval.id}`, {
      data: { status: 'approved' },
    })
    expect(rivalReview.ok(), await rivalReview.text()).toBeTruthy()
  } finally {
    await admin.close()
    await cleanupTestUser()
  }

  try {
    // First bidder submits using pt-BR currency formatting
    await page.getByRole('link', { name: 'Voltar ao leilão' }).click()
    await page.getByLabel('Seu lance em reais').fill('1.000,00')
    await page.getByRole('button', { name: 'Revisar lance' }).click()
    await page.getByRole('button', { name: 'Confirmar lance' }).click()
    await expect(page.getByText('Seu lance está na frente.')).toBeVisible()

    // Leading bidder cannot outbid themselves
    expect((await api.post('/api/auction-action', { data: bidData })).status()).toBe(409)

    // Second bidder races two concurrent bids for 105_000 (one succeeds, one conflicts)
    await deadline(auction.id, 75_000)
    const bids = [
      { ...bidData, nonce: crypto.randomUUID() },
      { ...bidData, nonce: crypto.randomUUID() },
    ]
    const racing = await Promise.all(
      bids.map((data) => rivalPage.request.post('/api/auction-action', { data })),
    )
    expect(racing.map((res) => res.status()).sort()).toStrictEqual([200, 409])
    const winner = bids[racing[0].ok() ? 0 : 1]
    // Idempotent retry returns 200
    expect((await rivalPage.request.post('/api/auction-action', { data: winner })).status()).toBe(
      200,
    )
    const extended = await payload.findByID({ collection: 'auctions', id: auction.id })
    expect(Date.parse(extended.endsAt) - Date.now()).toBeGreaterThan(100_000)

    // First bidder sees they were outbid
    await page.reload()
    await expect(page.getByText('Seu lance foi superado.')).toBeVisible()

    await deadline(auction.id, -1000)
    expect(
      (
        await api.post('/api/auction-action', {
          data: { ...bidData, amount: 110_000, nonce: crypto.randomUUID() },
        })
      ).status(),
    ).toBe(409)
    await Promise.all([settleAuction(payload, auction.id), settleAuction(payload, auction.id)])

    await rivalPage.goto(`/produtos/${slug}`)
    await expect(rivalPage.getByText('Você venceu o leilão.', { exact: false })).toBeVisible()
    await expect(
      rivalPage.locator('section').getByRole('link', { name: 'Falar no WhatsApp' }),
    ).toBeVisible()
    await rivalPage.getByRole('link', { name: 'Ver pedido' }).click()
    await expect(rivalPage).toHaveURL(/\/pedidos\/\d+$/)
    await expect(rivalPage.getByText('R$ 1.050,00')).toHaveCount(2)
    await expect(rivalPage.getByText('R$ 900,00')).toHaveCount(0)

    const orders = await payload.find({
      collection: 'orders',
      where: { checkoutKey: { equals: `auction/${auction.id}` } },
    })
    expect(orders.totalDocs).toBe(1)
    const reserved = await payload.findByID({ collection: 'products', id: product.id })
    expect(reserved).toMatchObject({ inventory: 0, availability: 'reserved' })
  } finally {
    await rivalContext.close()
  }
})

test('closes without bids, lists in auction filter, and displays cancellation on a relisted lot', async ({
  page,
}) => {
  const slug = `leilao-sem-lances-${crypto.randomUUID()}`
  const { payload, product, auction, cart } = await createLot(slug)
  await page.goto(`/loja?auction=true&q=${encodeURIComponent(product.title)}`)
  await expect(page.locator(`a[href="/produtos/${slug}"]`)).toBeVisible()

  const checkout = await page.request.post('/api/request-order', {
    data: {
      name: 'Comprador',
      phone: '51999991234',
      cartID: cart.id,
      secret: cart.secret,
      updatedAt: cart.updatedAt,
      amount: 90_000,
    },
  })
  expect(checkout.status()).toBe(409)
  expect((await checkout.json()).error).toContain('Retire do carrinho')
  await expect(
    payload.create({
      collection: 'carts',
      data: { currency: 'BRL', items: [{ product: product.id, quantity: 1 }] },
    }),
  ).rejects.toThrow('Itens em leilão')
  await deadline(auction.id, -1000)
  if (!process.env.AUCTION_TEST_WORKER) await settleAuction(payload, auction.id)
  await page.goto(`/produtos/${slug}`)
  await expect(page.getByText('Encerrado sem lances')).toBeVisible({ timeout: 25_000 })
  const relisted = await payload.create({
    collection: 'auctions',
    data: {
      product: product.id,
      status: 'scheduled',
      startsAt: new Date(Date.now() + 60_000).toISOString(),
      endsAt: new Date(Date.now() + 120_000).toISOString(),
      openingBid: 100_000,
      increment: 5_000,
    },
  })
  await payload.update({
    collection: 'auctions',
    id: relisted.id,
    data: { cancelReason: 'Lote retirado pela Fazenda' },
  })
  await page.reload()
  await expect(page.getByText('Leilão cancelado')).toBeVisible()
  await expect(page.getByText('Lote retirado pela Fazenda')).toBeVisible()
})

test('logs in as an existing approved buyer and places a bid', async ({ page }) => {
  const slug = `lote-aprovado-${crypto.randomUUID()}`
  const email = `${slug}@example.com`
  const password = 'Lote-Teste-2026'
  const { payload, auction } = await createLot(slug)

  await getBetterAuth(payload).api.signUpEmail({
    body: {
      email,
      name: 'Comprador Habilitado',
      password,
    },
  })

  const existingUser = (
    await payload.find({
      collection: 'users',
      where: { email: { equals: email } },
      limit: 1,
      overrideAccess: true,
    })
  ).docs[0]
  expect(existingUser).toBeDefined()

  await payload.update({
    collection: 'users',
    id: existingUser.id,
    data: { emailVerified: true, phone: '(51) 99999-4321' },
    overrideAccess: true,
  })

  await payload.create({
    collection: 'auction-approvals',
    data: {
      buyer: existingUser.id,
      status: 'approved',
    },
    overrideAccess: true,
  })

  await page.goto(`/produtos/${slug}`)
  await expect(page.getByText('Leilão aberto')).toBeVisible()
  await page.getByRole('link', { name: 'Solicitar aprovação para dar lances' }).click()

  await page.getByRole('main').getByRole('link', { name: 'Entrar', exact: true }).click()
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Continuar' }).click()

  await expect(page.getByText('Sua conta está habilitada para dar lances.')).toBeVisible()
  await page.getByRole('link', { name: 'Voltar ao leilão' }).click()

  await page.getByRole('button', { name: /Lance mínimo \(R\$\s*1\.000,00\)/ }).click()
  await expect(page.getByText(/Confirme seu lance de R\$\s*1\.000,00\./)).toBeVisible()
  await page.getByRole('button', { name: 'Confirmar lance' }).click()

  await expect(page.getByText('Seu lance está na frente.')).toBeVisible()
  await expect(page.getByText('1 lance')).toBeVisible()
  await expect(page.getByText(/R\$\s*1\.000,00\s*\(seu lance\)/)).toBeVisible()

  const bids = await payload.find({
    collection: 'auction-bids',
    where: {
      and: [{ auction: { equals: auction.id } }, { buyer: { equals: existingUser.id } }],
    },
    overrideAccess: true,
  })
  expect(bids.totalDocs).toBe(1)
  expect(bids.docs[0].amount).toBe(100_000)
})

test('hides read-only outcome fields on admin create and receives live SSE updates without 429 storm', async ({
  page,
}) => {
  test.setTimeout(60_000)
  const slug = `lote-admin-sse-${crypto.randomUUID()}`
  const { payload, product, auction } = await createLot(slug)

  await seedTestUser()
  try {
    await login({ page, user: testUser })

    await page.goto('/admin/collections/auctions/create')
    await expect(page.locator('label[for="field-product"]')).toBeVisible()
    await expect(page.locator('label[for="field-openingBid"]')).toBeVisible()
    await expect(page.locator('label[for="field-status"]')).toHaveCount(0)
    await expect(page.locator('label[for="field-order"]')).toHaveCount(0)

    await page.goto(`/admin/collections/auctions/${auction.id}`)
    await expect(page.locator('label[for="field-status"]')).toBeVisible()
    await expect(page.getByText('Agendado ou aberto')).toBeVisible()
    await expect(page.locator('label[for="field-order"]')).toHaveCount(0)
  } finally {
    await cleanupTestUser()
  }

  // Prepare an approved bidder to place a bid server-side while the page stays open
  const bidder = await payload.create({
    collection: 'users',
    data: {
      email: `sse-bidder-${slug}@example.com`,
      name: 'Comprador SSE',
      roles: ['customer'],
    },
    overrideAccess: true,
  })
  await auctionTransaction(payload, async (req) => {
    const db = await transactionSession(payload, req.transactionID)
    await db.execute(sql`UPDATE users SET email_verified = true WHERE id = ${bidder.id}`)
  })
  await requestApproval(payload, bidder.id, '(51) 99999-0001')
  const approval = (
    await payload.find({
      collection: 'auction-approvals',
      where: { buyer: { equals: bidder.id } },
      limit: 1,
      overrideAccess: true,
    })
  ).docs[0]
  await payload.update({
    collection: 'auction-approvals',
    id: approval.id,
    data: { status: 'approved' },
    overrideAccess: true,
  })

  const statusResponses: number[] = []
  let streamStatus: number | undefined
  let streamContentType = ''
  const onResponse = (res: {
    url: () => string
    status: () => number
    headers: () => Record<string, string>
  }) => {
    if (res.url().includes(`/api/auction-status/${product.id}`)) {
      statusResponses.push(res.status())
    }
    if (res.url().includes(`/api/auction-stream/${product.id}`)) {
      streamStatus = res.status()
      streamContentType = res.headers()['content-type'] ?? ''
    }
  }
  page.on('response', onResponse)
  try {
    await page.goto(`/produtos/${slug}`)
    await expect(page.getByText('Leilão aberto')).toBeVisible()
    await expect(page.getByRole('timer')).toContainText(/minuto|segundo|hora|dia/)
    await expect(page.getByRole('timer')).not.toHaveText(/^\d{2,}:\d{2}:\d{2}$/)
    await expect.poll(() => streamStatus, { timeout: 10_000 }).toBe(200)
    expect(streamContentType).toContain('text/event-stream')
    await expect.poll(() => statusResponses.length, { timeout: 10_000 }).toBeGreaterThanOrEqual(1)

    // Place bid on server -> storefront must update live via SSE without reload or polling
    await placeBid(payload, auction.id, bidder.id, 100_000, crypto.randomUUID())
    await expect(page.getByText('1 lance')).toBeVisible({ timeout: 3_000 })
    await expect(page.getByText(/Maior lance\s*R\$\s*1\.000,00/)).toBeVisible({ timeout: 3_000 })

    // Settle on server -> storefront must transition live to sold without reload
    await deadline(auction.id, -1_000)
    await settleAuction(payload, auction.id)
    await expect(page.getByText('Leilão encerrado')).toBeVisible({ timeout: 3_000 })
  } finally {
    page.off('response', onResponse)
  }

  expect(statusResponses.every((status) => status === 200)).toBe(true)
  expect(statusResponses.length).toBeLessThanOrEqual(2)
  await expect(page.getByText('Não foi possível atualizar o leilão')).toHaveCount(0)
})

test('integrates optional WhatsApp phone across signup, account, and auction approval', async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000)
  const payload = await getPayload({ config })
  const password = 'Lote-Teste-2026'

  // 1) User signs up WITH optional phone -> pre-filled on /habilitacao-leilao
  const emailWithPhone = `phone-signup-${crypto.randomUUID()}@example.com`
  await page.goto('/criar-conta')
  await page.getByLabel('Nome', { exact: true }).fill('Comprador Com Telefone')
  await page.getByLabel('Endereço de e-mail').fill(emailWithPhone)
  await page.getByLabel('WhatsApp com DDD (opcional)').fill('51998887766')
  await page.getByLabel('Nova senha', { exact: true }).fill(password)
  await page.getByLabel('Confirmar senha').fill(password)
  await page.getByRole('button', { name: 'Criar conta', exact: true }).click()
  await page.waitForURL(/\/minha-conta/)
  await expect(page.getByLabel('WhatsApp com DDD (opcional)')).toHaveValue('(51) 99888-7766')

  const userWithPhone = (
    await payload.find({
      collection: 'users',
      where: { email: { equals: emailWithPhone } },
      limit: 1,
      overrideAccess: true,
    })
  ).docs[0]
  await payload.update({
    collection: 'users',
    id: userWithPhone.id,
    data: { emailVerified: true },
    overrideAccess: true,
  })

  await page.goto('/habilitacao-leilao')
  await expect(page.getByLabel('Número de WhatsApp com DDD')).toHaveValue('(51) 99888-7766')
  await page.getByRole('button', { name: 'Enviar solicitação' }).click()
  await expect(page.getByText('Sua solicitação está em análise.')).toBeVisible()

  const approvalWithPhone = (
    await payload.find({
      collection: 'auction-approvals',
      where: { buyer: { equals: userWithPhone.id } },
      limit: 1,
      depth: 1,
      overrideAccess: true,
    })
  ).docs[0]
  expect(approvalWithPhone.phone).toBe('(51) 99888-7766')

  // Verify admin approval view displays virtual phone live from users.phone
  await seedTestUser()
  const adminPage = await browser.newPage()
  try {
    await login({ page: adminPage, user: testUser })
    await adminPage.goto(`/admin/collections/auction-approvals/${approvalWithPhone.id}`)
    await expect(adminPage.locator('#field-phone')).toHaveValue('(51) 99888-7766')
  } finally {
    await adminPage.close()
    await cleanupTestUser()
  }

  // 2) User signs up WITHOUT phone -> submits on /habilitacao-leilao -> synced to /minha-conta
  const emailWithoutPhone = `no-phone-signup-${crypto.randomUUID()}@example.com`
  const secondContext = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  const secondPage = await secondContext.newPage()
  try {
    await secondPage.goto('/criar-conta')
    await secondPage.getByLabel('Nome', { exact: true }).fill('Comprador Sem Telefone')
    await secondPage.getByLabel('Endereço de e-mail').fill(emailWithoutPhone)
    await secondPage.getByLabel('Nova senha', { exact: true }).fill(password)
    await secondPage.getByLabel('Confirmar senha').fill(password)
    await secondPage.getByRole('button', { name: 'Criar conta', exact: true }).click()
    await secondPage.waitForURL(/\/minha-conta/)
    await expect(secondPage.getByLabel('WhatsApp com DDD (opcional)')).toHaveValue('')

    const userWithoutPhone = (
      await payload.find({
        collection: 'users',
        where: { email: { equals: emailWithoutPhone } },
        limit: 1,
        overrideAccess: true,
      })
    ).docs[0]
    await payload.update({
      collection: 'users',
      id: userWithoutPhone.id,
      data: { emailVerified: true },
      overrideAccess: true,
    })

    await secondPage.goto('/habilitacao-leilao')
    await expect(secondPage.getByLabel('Número de WhatsApp com DDD')).toHaveValue('')
    await secondPage.getByLabel('Número de WhatsApp com DDD').fill('(51) 99777-6655')
    await secondPage.getByRole('button', { name: 'Enviar solicitação' }).click()
    await expect(secondPage.getByText('Sua solicitação está em análise.')).toBeVisible()

    await secondPage.goto('/minha-conta')
    await expect(secondPage.getByLabel('WhatsApp com DDD (opcional)')).toHaveValue('(51) 99777-6655')
  } finally {
    await secondContext.close()
  }
})

test('shows failed auction notifications alert in admin dashboard and allows manual retry', async ({
  page,
}) => {
  test.setTimeout(60_000)
  const slug = `lote-notif-admin-${crypto.randomUUID()}`
  const { payload, auction } = await createLot(slug)

  const notification = await payload.create({
    collection: 'auction-notifications',
    overrideAccess: true,
    context: { auctionNotificationWorker: true },
    data: {
      dedupeKey: `e2e-failed:${auction.id}:${crypto.randomUUID()}`,
      kind: 'won_buyer',
      status: 'failed',
      recipient: `${slug}@example.com`,
      subject: `Falha simulada leilão #${auction.id}`,
      body: 'Mensagem de teste para reenvio manual.',
      auction: auction.id,
      attempts: 5,
      maxAttempts: 5,
      nextAttemptAt: new Date().toISOString(),
      lastError: 'SMTP 550 mailbox unavailable',
    },
  })

  await seedTestUser()
  try {
    await login({ page, user: testUser })
    await page.goto('/admin')
    await expect(page.getByText('Atenção operacional (e-mails e leilões)')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Revisar e reenviar' })).toBeVisible()

    await page.goto(`/admin/collections/auction-notifications/${notification.id}`)
    await expect(page.locator('#field-lastError')).toHaveValue('SMTP 550 mailbox unavailable')

    // Admin transitions failed -> pending via Payload REST API (same hook path as saving in admin UI)
    const retryRes = await page.request.patch(`/api/auction-notifications/${notification.id}`, {
      data: { status: 'pending' },
    })
    expect(retryRes.ok(), await retryRes.text()).toBeTruthy()
    const updated = (await retryRes.json()) as {
      doc: { status: string; attempts: number; lastError: string | null }
    }
    expect(updated.doc.status).toBe('pending')
    expect(updated.doc.attempts).toBe(0)
    expect(updated.doc.lastError ?? null).toBeNull()
  } finally {
    await cleanupTestUser()
  }
})
