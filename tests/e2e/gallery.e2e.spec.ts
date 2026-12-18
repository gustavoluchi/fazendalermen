import { expect, test } from '@playwright/test'
import filenames from '../../src/components/farmPhotos.json'

test('browse farm photos', async ({ page }) => {
  await page.goto('/a-fazenda')
  const article = page.locator('article')
  await expect(article.locator('img')).toHaveCount(filenames.length)
  await expect(article.getByText(/Ver animais disponíveis|Falar com Renato Lermen/)).toHaveCount(0)
  await expect(article.getByRole('link', { name: 'Explorar a Loja' })).toBeVisible()
  const gallery = page.getByRole('region', { name: 'Fotos da fazenda' })
  await gallery.scrollIntoViewIfNeeded()
  const images = gallery.getByRole('img')
  await expect(images).toHaveCount(filenames.length)
  await expect(images.first()).toBeInViewport()
  await gallery.getByRole('button', { name: 'Próxima foto' }).click()
  const second = gallery.getByRole('group', { name: '2 de 111', exact: true }).getByRole('img')
  await expect(second).toBeInViewport({ ratio: 0.9 })
  await expect
    .poll(() => second.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0)
  await gallery.getByRole('button', { name: 'Foto anterior' }).click()
  await expect(images.first()).toBeInViewport({ ratio: 0.9 })
})
