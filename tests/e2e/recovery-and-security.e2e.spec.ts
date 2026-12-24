import { expect, test } from '@playwright/test'
import { getPayload } from 'payload'

import { contactFormData } from '../../src/endpoints/seed/contact-form'
import config from '../../src/payload.config'
import { deleteUserByEmail } from '../helpers/seedUser'

test.describe('Password recovery, guest order tokens, customer isolation, and contact form', () => {
  test('completes full password recovery flow from /esqueci-minha-senha to /redefinir-senha and login', async ({
    page,
  }) => {
    test.setTimeout(120_000)
    const run = crypto.randomUUID()
    const email = `reset-${run}@fazendalermen.test`
    const oldPassword = 'OldPassword123!'
    const newPassword = 'NewPassword456!'
    const payload = await getPayload({ config })

    try {
      const signup = await page.request.post('/api/auth/sign-up/email', {
        data: { name: 'Cliente Recuperação', email, password: oldPassword },
        headers: { Origin: 'http://localhost:3000' },
      })
      expect(signup.ok(), await signup.text()).toBeTruthy()
      const { user } = (await signup.json()) as { user: { id: string | number } }

      // Sign out so password reset login flow starts unauthenticated
      await page.goto('/sair')
      await expect(page.getByRole('heading', { name: /saiu da sua conta/i })).toBeVisible()

      // Missing token shows explicit error on submit
      await page.goto('/redefinir-senha')
      await page.getByLabel('Nova senha', { exact: true }).fill(newPassword)
      await page.getByLabel('Confirmar nova senha').fill(newPassword)
      await page.getByRole('button', { name: 'Redefinir senha' }).click()
      await expect(page.getByText('Link de redefinição inválido ou expirado.')).toBeVisible()

      // Request password reset
      await page.goto('/esqueci-minha-senha')
      await expect(page.getByRole('heading', { name: 'Esqueci minha senha' })).toBeVisible()
      await page.getByLabel('Endereço de e-mail').fill(email)
      await page.getByRole('button', { name: 'Recuperar senha' }).click()
      await expect(page.getByRole('heading', { name: 'Solicitação enviada' })).toBeVisible()

      // Retrieve the Better Auth verification token generated for the user
      const verifications = await payload.find({
        collection: 'verifications',
        where: {
          value: { equals: String(user.id) },
          identifier: { like: 'reset-password:' },
        },
        sort: '-createdAt',
        limit: 1,
        overrideAccess: true,
      })
      expect(verifications.totalDocs).toBe(1)
      const token = verifications.docs[0].identifier.replace(/^reset-password:/, '')
      expect(token.length).toBeGreaterThan(8)

      // Follow Better Auth's reset callback URL -> redirects to /redefinir-senha?token=...
      const callbackURL = encodeURIComponent('http://localhost:3000/redefinir-senha')
      await page.goto(`/api/auth/reset-password/${token}?callbackURL=${callbackURL}`)
      await expect(page).toHaveURL(/\/redefinir-senha\?token=/)

      await page.getByLabel('Nova senha', { exact: true }).fill(newPassword)
      await page.getByLabel('Confirmar nova senha').fill(newPassword)
      await page.getByRole('button', { name: 'Redefinir senha' }).click()
      await expect(page.getByRole('heading', { name: 'Senha redefinida' })).toBeVisible()

      await page.getByRole('link', { name: 'Ir para o login' }).click()
      await expect(page).toHaveURL(/\/entrar/)

      await page.locator('input[name="email"]').fill(email)
      await page.locator('input[name="password"]').fill(oldPassword)
      await page.getByRole('button', { name: 'Continuar' }).click()
      await expect(page.getByText('E-mail ou senha inválidos.')).toBeVisible()

      await page.locator('input[name="password"]').fill(newPassword)
      await page.getByRole('button', { name: 'Continuar' }).click()
      await page.waitForURL(/\/minha-conta/)
      await expect(page.getByRole('heading', { name: 'Chaves de acesso' })).toBeVisible()
    } finally {
      await deleteUserByEmail(payload, email)
    }
  })

  test('enforces guest order access tokens and isolates orders between authenticated customers', async ({
    browser,
    page,
  }) => {
    test.setTimeout(120_000)
    const run = crypto.randomUUID()
    const payload = await getPayload({ config })
    const createdOrderIds: number[] = []
    const emailA = `owner-a-${run}@fazendalermen.test`
    const emailB = `other-b-${run}@fazendalermen.test`
    const password = 'OrderIsoPassword123!'

    const guestEmail = `guest-${run}@example.com`
    const guestOrder = await payload.create({
      collection: 'orders',
      overrideAccess: true,
      data: {
        buyerName: 'Visitante E-mail',
        customerEmail: guestEmail,
        amount: 150_000,
        currency: 'BRL',
        status: 'pending',
        checkoutKey: `guest-email-${run}`,
      },
    })
    createdOrderIds.push(guestOrder.id)

    const phoneGuestOrder = await payload.create({
      collection: 'orders',
      overrideAccess: true,
      data: {
        buyerName: 'Visitante Telefone',
        buyerPhone: '(51) 99123-4567',
        amount: 120_000,
        currency: 'BRL',
        status: 'pending',
        checkoutKey: `guest-phone-${run}`,
      },
    })
    createdOrderIds.push(phoneGuestOrder.id)

    try {
      // Guest email order checks
      const noTokenRes = await page.goto(`/pedidos/${guestOrder.id}`)
      expect(noTokenRes?.status()).toBe(404)

      const wrongTokenRes = await page.goto(
        `/pedidos/${guestOrder.id}?accessToken=wrong-token&email=${encodeURIComponent(guestEmail)}`,
      )
      expect(wrongTokenRes?.status()).toBe(404)

      const wrongEmailRes = await page.goto(
        `/pedidos/${guestOrder.id}?accessToken=${guestOrder.accessToken}&email=other@example.com`,
      )
      expect(wrongEmailRes?.status()).toBe(404)

      const missingEmailRes = await page.goto(
        `/pedidos/${guestOrder.id}?accessToken=${guestOrder.accessToken}`,
      )
      expect(missingEmailRes?.status()).toBe(404)

      const validGuestRes = await page.goto(
        `/pedidos/${guestOrder.id}?accessToken=${guestOrder.accessToken}&email=${encodeURIComponent(guestEmail)}`,
      )
      expect(validGuestRes?.status()).toBe(200)
      await expect(page.getByRole('heading', { name: `Pedido #${guestOrder.id}` })).toBeVisible()

      // Guest phone-only order checks
      const wrongPhoneTokenRes = await page.goto(
        `/pedidos/${phoneGuestOrder.id}?accessToken=wrong-token`,
      )
      expect(wrongPhoneTokenRes?.status()).toBe(404)

      const validPhoneRes = await page.goto(
        `/pedidos/${phoneGuestOrder.id}?accessToken=${phoneGuestOrder.accessToken}`,
      )
      expect(validPhoneRes?.status()).toBe(200)
      await expect(
        page.getByRole('heading', { name: `Pedido #${phoneGuestOrder.id}` }),
      ).toBeVisible()

      // Customer A & Customer B order isolation
      const signupA = await page.request.post('/api/auth/sign-up/email', {
        data: { name: 'Comprador A', email: emailA, password },
        headers: { Origin: 'http://localhost:3000' },
      })
      expect(signupA.ok(), await signupA.text()).toBeTruthy()
      const userA = ((await signupA.json()) as { user: { id: string | number } }).user

      const orderA = await payload.create({
        collection: 'orders',
        overrideAccess: true,
        data: {
          customer: Number(userA.id),
          customerEmail: emailA,
          buyerName: 'Comprador A',
          amount: 250_000,
          currency: 'BRL',
          status: 'pending',
          checkoutKey: `owner-a-${run}`,
        },
      })
      createdOrderIds.push(orderA.id)

      // Owner A can view own order
      const ownerRes = await page.goto(`/pedidos/${orderA.id}`)
      expect(ownerRes?.status()).toBe(200)
      await expect(page.getByRole('heading', { name: `Pedido #${orderA.id}` })).toBeVisible()

      // Customer B in isolated context cannot view Customer A's order (even with accessToken)
      const contextB = await browser.newContext()
      try {
        const pageB = await contextB.newPage()
        const signupB = await pageB.request.post('/api/auth/sign-up/email', {
          data: { name: 'Comprador B', email: emailB, password },
          headers: { Origin: 'http://localhost:3000' },
        })
        expect(signupB.ok(), await signupB.text()).toBeTruthy()

        const crossRes = await pageB.goto(`/pedidos/${orderA.id}`)
        expect(crossRes?.status()).toBe(404)

        const crossWithTokenRes = await pageB.goto(
          `/pedidos/${orderA.id}?accessToken=${orderA.accessToken}&email=${encodeURIComponent(emailA)}`,
        )
        expect(crossWithTokenRes?.status()).toBe(404)
      } finally {
        await contextB.close()
      }
    } finally {
      for (const id of createdOrderIds) {
        await payload.delete({ collection: 'orders', id, overrideAccess: true }).catch(() => undefined)
      }
      await deleteUserByEmail(payload, emailA)
      await deleteUserByEmail(payload, emailB)
    }
  })

  test('submits public FormBlock contact form and persists submission', async ({ page }) => {
    const run = crypto.randomUUID()
    const payload = await getPayload({ config })
    const context = { disableRevalidate: true }
    let formId: number | null = null
    let pageId: number | null = null

    try {
      const form = await payload.create({
        collection: 'forms',
        overrideAccess: true,
        data: {
          ...contactFormData(),
          title: `Contato E2E ${run}`,
        },
      })
      formId = form.id

      const slug = `e2e-form-block-${run}`
      const contactPage = await payload.create({
        collection: 'pages',
        overrideAccess: true,
        context,
        data: {
          title: `Contato E2E ${run}`,
          slug,
          _status: 'published',
          hero: { type: 'none' },
          layout: [{ blockType: 'formBlock', form: form.id, enableIntro: false }],
        },
      })
      pageId = contactPage.id

      await page.goto(`/${slug}`)
      await page.getByLabel('Nome completo').fill('Carlos Mendes')
      await page.getByLabel('E-mail').fill(`carlos-${run}@example.com`)
      await page.getByLabel('Telefone / WhatsApp').fill('(51) 99666-5544')
      await page.getByLabel('Mensagem').fill('Quero informações sobre touros Angus.')
      await page.getByRole('button', { name: 'Enviar mensagem' }).click()

      await expect(page.getByText('Mensagem enviada com sucesso!')).toBeVisible()

      const submissions = await payload.find({
        collection: 'form-submissions',
        where: { form: { equals: form.id } },
        overrideAccess: true,
      })
      expect(submissions.totalDocs).toBe(1)
      expect(submissions.docs[0].submissionData).toStrictEqual(
        expect.arrayContaining([
          expect.objectContaining({ field: 'full-name', value: 'Carlos Mendes' }),
          expect.objectContaining({ field: 'email', value: `carlos-${run}@example.com` }),
          expect.objectContaining({
            field: 'message',
            value: 'Quero informações sobre touros Angus.',
          }),
        ]),
      )

      await payload.delete({
        collection: 'form-submissions',
        id: submissions.docs[0].id,
        overrideAccess: true,
      })
    } finally {
      if (pageId) {
        await payload
          .delete({ collection: 'pages', id: pageId, overrideAccess: true, context })
          .catch(() => undefined)
      }
      if (formId) {
        await payload.delete({ collection: 'forms', id: formId, overrideAccess: true }).catch(() => undefined)
      }
    }
  })
})
