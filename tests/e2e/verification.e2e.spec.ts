import { expect, test } from '@playwright/test'

// Run against an isolated dev database with Mailpit on ports 1025 and 8025.
test('Confirmar e-mail pela Minha conta', async ({ page }) => {
  // biome-ignore lint/suspicious/noSkippedTests: Conditionally skipped when MAILPIT_URL is not configured
  test.skip(!process.env.MAILPIT_URL, 'Requires a local Mailpit inbox')
  test.setTimeout(150000)
  const email = `conta-${Date.now()}@example.com`
  const api = page.request
  const signup = await api.post('/api/auth/sign-up/email', {
    data: { name: 'Cliente Teste', email, password: 'Teste-Conta-2026' },
    headers: { Origin: 'http://localhost:3000' },
  })
  expect(signup.ok(), await signup.text()).toBeTruthy()
  const { user } = await signup.json()
  const messages = async () => {
    const res = await api.get(`${process.env.MAILPIT_URL}/api/v1/search?query=to:${email}`)
    return (await res.json()).messages
  }
  await expect.poll(async () => (await messages()).length).toBe(1)
  await api.patch(`/api/users/${user.id}`, { data: { emailVerified: true } })
  await page.goto('/minha-conta')
  const button = page.getByRole('button', { name: 'Reenviar confirmação' })
  await button.click()
  await expect(page.getByText('Enviamos um link', { exact: false })).toBeVisible()
  await expect(button).toBeDisabled()
  await expect.poll(async () => (await messages()).length).toBe(2)
  const [latest] = await messages()
  const message = await api.get(`${process.env.MAILPIT_URL}/api/v1/message/${latest.ID}`)
  const { HTML, Text } = await message.json()
  await page.setContent(HTML)
  const link = page.getByRole('link', { name: 'Confirmar meu e-mail' })
  expect(Text).toContain(await link.getAttribute('href'))
  await link.click()
  await expect(page.getByRole('heading', { name: 'E-mail confirmado' })).toBeVisible()
  await page.goto('/minha-conta')
  await expect(page.getByText('E-mail verificado', { exact: true })).toBeVisible()
  await expect(button).toHaveCount(0)
  const edit = await api.patch(`/api/users/${user.id}`, { data: { email: `novo-${email}` } })
  expect((await edit.json()).doc.emailVerified).toBe(false)
})
