import { test, expect } from '@playwright/test'
import { login } from '../helpers/login'
import { seedTestUser, cleanupTestUser, testUser } from '../helpers/seedUser'

test.describe('Admin Panel', () => {
  test.beforeAll(async () => {
    await seedTestUser()
  })

  test.afterAll(async () => {
    await cleanupTestUser()
  })

  test('can login and navigate dashboard, list view, and edit view', async ({ page }) => {
    await login({ page, user: testUser })

    await expect(page).toHaveURL('http://localhost:3000/admin')
    const dashboardArtifact = page.getByRole('heading', {
      name: /Bem-vindo ao painel da Fazenda Lermen/i,
    })
    await expect(dashboardArtifact).toBeVisible()

    await page.goto('http://localhost:3000/admin/collections/users')
    await expect(page).toHaveURL('http://localhost:3000/admin/collections/users')
    const listViewArtifact = page.getByRole('heading', { level: 1, name: 'Users' })
    await expect(listViewArtifact).toBeVisible()

    await page.goto('http://localhost:3000/admin/collections/users/create')
    await expect(page).toHaveURL(/\/admin\/collections\/users\/[a-zA-Z0-9-_]+/)
    const editViewArtifact = page.locator('input[name="email"]')
    await expect(editViewArtifact).toBeVisible()
  })
})
