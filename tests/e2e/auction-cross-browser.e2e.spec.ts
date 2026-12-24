import { sql } from '@payloadcms/db-postgres'
import { expect, test } from '@playwright/test'
import { getPayload } from 'payload'

import { placeBid, requestApproval, settleAuction } from '../../src/lib/auctions/service'
import { auctionTransaction, transactionSession } from '../../src/lib/auctions/transaction'
import config from '../../src/payload.config'

test.describe('Auction cross-browser, reconnect and accessibility', () => {
  test('supports accessible registration, keyboard bidding, stream reconnect recovery and final winning result', async ({
    page,
  }, testInfo) => {
    test.setTimeout(150_000)
    const slug = `lote-xbrowser-${testInfo.project.name}-${crypto.randomUUID()}`
    const payload = await getPayload({ config })

    const product = await payload.create({
      collection: 'products',
      data: {
        title: `Lote Acessível ${testInfo.project.name}`,
        slug,
        _status: 'published',
        inventory: 1,
        availability: 'available',
        priceInBRLEnabled: true,
        priceInBRL: 90_000,
      },
      overrideAccess: true,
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
      overrideAccess: true,
    })

    // Prepare a rival approved bidder for the reconnect/outbid step
    const rivalEmail = `rival-${slug}@example.com`
    const rival = await payload.create({
      collection: 'users',
      data: { email: rivalEmail, name: 'Rival Reconexão', roles: ['customer'] },
      overrideAccess: true,
    })
    await auctionTransaction(payload, async (req) => {
      const db = await transactionSession(payload, req.transactionID)
      await db.execute(sql`UPDATE users SET email_verified = true WHERE id = ${rival.id}`)
    })
    await requestApproval(payload, rival.id, '(51) 98888-9000')
    const rivalApproval = (
      await payload.find({
        collection: 'auction-approvals',
        where: { buyer: { equals: rival.id } },
        limit: 1,
        overrideAccess: true,
      })
    ).docs[0]
    await payload.update({
      collection: 'auction-approvals',
      id: rivalApproval.id,
      data: { status: 'approved' },
      overrideAccess: true,
    })

    // Abort the first SSE stream attempt so reconnect + fallback polling is exercised
    let streamAttempts = 0
    await page.route(`**/api/auction-stream/${product.id}`, async (route) => {
      streamAttempts += 1
      if (streamAttempts === 1) {
        await route.abort('connectionreset')
        return
      }
      await route.continue()
    })

    // 1. Semantic and screen-reader oriented checks as a guest
    await page.goto(`/produtos/${slug}`)
    const section = page.getByRole('region', { name: 'Leilão online' })
    await expect(section).toBeVisible()
    const phaseStatus = section.getByRole('status').filter({ hasText: 'Leilão aberto' })
    await expect(phaseStatus).toHaveAttribute('aria-live', 'polite')
    await expect(phaseStatus).toBeVisible()
    const timer = section.getByRole('timer')
    await expect(timer).toHaveAttribute('aria-live', 'off')

    // 2. Register and request auction approval
    await section.getByRole('link', { name: 'Solicitar aprovação para dar lances' }).click()
    await page.getByRole('link', { name: 'Criar conta' }).click()
    await page.getByLabel('Nome').fill('Comprador Acessível')
    const buyerEmail = `${slug}@example.com`
    await page.getByLabel('E-mail').fill(buyerEmail)
    await page.getByLabel('Nova senha', { exact: true }).fill('Lote-Teste-2026')
    await page.getByLabel('Confirmar senha').fill('Lote-Teste-2026')
    await page.getByRole('button', { name: 'Criar conta', exact: true }).click()
    await expect(page.getByText('Confirme seu e-mail', { exact: true })).toBeVisible()

    const buyer = (
      await payload.find({
        collection: 'users',
        where: { email: { equals: buyerEmail } },
        limit: 1,
        overrideAccess: true,
      })
    ).docs[0]
    await auctionTransaction(payload, async (req) => {
      const db = await transactionSession(payload, req.transactionID)
      await db.execute(sql`UPDATE users SET email_verified = true WHERE id = ${buyer.id}`)
    })
    await page.reload()
    await page.getByLabel('Número de WhatsApp com DDD').fill('(51) 99999-2468')
    await page.getByRole('button', { name: 'Enviar solicitação' }).click()
    await expect(page.getByText('Sua solicitação está em análise.')).toBeVisible()

    const approval = (
      await payload.find({
        collection: 'auction-approvals',
        where: { buyer: { equals: buyer.id } },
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

    // 3. Keyboard-only bidding + accessibility error & focus management checks
    await page.getByRole('link', { name: 'Voltar ao leilão' }).click()
    const amountInput = page.getByLabel('Seu lance em reais')
    await expect(amountInput).toBeVisible()
    await expect(amountInput).toHaveAttribute('aria-describedby', /.+/)

    // Invalid bid triggers aria-invalid and role="alert"
    await amountInput.focus()
    await amountInput.fill('abc')
    await page.keyboard.press('Enter')
    await expect(amountInput).toHaveAttribute('aria-invalid', 'true')
    await expect(section.getByRole('alert')).toContainText('Informe o valor em reais')

    // Valid bid opens confirmation region and moves focus into it; Escape cancels back to input
    await amountInput.fill('1.000,00')
    await page.keyboard.press('Enter')
    const confirmRegion = page.getByRole('region', { name: 'Confirmação de lance' })
    await expect(confirmRegion).toBeVisible()
    await expect(confirmRegion).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(confirmRegion).toHaveCount(0)
    await expect(amountInput).toBeFocused()

    // Confirm via keyboard using the quick minimum bid button
    const minBidButton = page.getByRole('button', { name: /Lance mínimo/ })
    await minBidButton.focus()
    await page.keyboard.press('Enter')
    await expect(confirmRegion).toBeFocused()
    const confirmButton = confirmRegion.getByRole('button', { name: 'Confirmar lance' })
    await confirmButton.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByText('Seu lance está na frente.')).toBeVisible()

    // 4. Rival outbids while stream recovers/reconnects via fallback polling
    await placeBid(payload, auction.id, rival.id, 105_000, crypto.randomUUID())
    await expect(page.getByText('Seu lance foi superado.')).toBeVisible({ timeout: 15_000 })

    // 5. Buyer counter-bids and auction settles to final winning order result
    await page.getByRole('button', { name: /Lance mínimo \(R\$\s*1\.100,00\)/ }).click()
    await page.getByRole('button', { name: 'Confirmar lance' }).click()
    await expect(page.getByText('Seu lance está na frente.')).toBeVisible()

    await auctionTransaction(payload, async (req) => {
      const db = await transactionSession(payload, req.transactionID)
      await db.execute(
        sql`UPDATE auctions SET ends_at = ${new Date(Date.now() - 1000).toISOString()} WHERE id = ${auction.id}`,
      )
    })
    await settleAuction(payload, auction.id)

    await expect(page.getByText('Leilão encerrado')).toBeVisible({ timeout: 15_000 })
    await expect(page.getByText('Você venceu o leilão.', { exact: false })).toBeVisible()
    await page.getByRole('link', { name: 'Ver pedido' }).click()
    await expect(page).toHaveURL(/\/pedidos\/\d+$/)
    await expect(page.getByRole('listitem').getByText('R$ 1.100,00')).toBeVisible()
  })
})
