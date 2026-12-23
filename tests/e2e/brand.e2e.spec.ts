import { expect, test } from '@playwright/test'

test('volta ao início pela marca da Fazenda Lermen', async ({ page }) => {
  await page.goto('/a-fazenda')
  const brand = page.getByRole('navigation').getByRole('link', { name: /Fazenda Lermen/i })
  await expect(brand.locator('img')).toHaveAttribute('src', '/simbolo-lermen.svg')
  await brand.click()
  await expect(page).toHaveURL('/', { timeout: 15000 })
  await expect(brand.locator('img')).toHaveAttribute('src', '/simbolo-lermen.svg')
  await expect(page.locator('link[rel="icon"][href="/favicon.ico"]')).not.toHaveCount(0)
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(brand.locator('img')).toBeInViewport()
  const footer = page.getByRole('contentinfo').getByRole('link', { name: 'Fazenda Lermen' })
  await footer.scrollIntoViewIfNeeded()
  await expect
    .poll(() => footer.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0)
})
