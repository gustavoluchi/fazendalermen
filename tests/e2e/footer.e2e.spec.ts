import assert from 'node:assert/strict'
import { expect, test } from '@playwright/test'

for (const { name, width } of [
  { name: 'desktop', width: 1546 },
  { name: 'mobile', width: 390 },
]) {
  test(`spaces footer columns and opens help in ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/como-comprar')

    const footer = page.getByRole('contentinfo')
    const brand = footer.getByRole('link', { name: 'Fazenda Lermen' })
    const navigation = footer.getByRole('navigation', { name: 'Navegação do rodapé' })
    const information = footer.getByRole('navigation', { name: 'Informações e políticas' })
    await expect(brand).toBeVisible()
    await expect(navigation).toBeVisible()
    await expect(information).toBeVisible()

    const [brandBox, navigationBox, informationBox] = await Promise.all([
      brand.boundingBox(),
      navigation.boundingBox(),
      information.boundingBox(),
    ])
    assert(brandBox && navigationBox && informationBox)
    expect(informationBox.x - (navigationBox.x + navigationBox.width)).toBeGreaterThanOrEqual(20)
    expect(informationBox.x + informationBox.width).toBeLessThanOrEqual(width)
    expect(informationBox.y).toBe(navigationBox.y)

    expect(navigationBox.y === brandBox.y).toBe(name === 'desktop')
    expect(navigationBox.x === brandBox.x).toBe(name === 'mobile')

    const faq = information.getByRole('link', { name: 'Perguntas frequentes' })
    await faq.scrollIntoViewIfNeeded()
    await expect(faq).toBeInViewport()
    await faq.click()
    await expect(page.getByRole('heading', { name: 'Perguntas frequentes' })).toBeVisible()
  })
}
