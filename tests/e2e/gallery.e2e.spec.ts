import { expect, test } from '@playwright/test'
import photoDescriptions from '../../src/components/farmPhotos.json'

test('browse farm photos and jump directly using thumbnails', async ({ page }) => {
  const descriptions = Object.values(photoDescriptions)
  await page.goto('/a-fazenda')
  const article = page.locator('article')
  await expect(article.locator('img')).toHaveCount(descriptions.length)
  await expect(article.getByText(/Ver animais disponíveis|Falar com Renato Lermen/)).toHaveCount(0)
  await expect(article.getByRole('link', { name: 'Explorar a Loja' })).toBeVisible()

  const gallery = page.getByRole('region', { name: 'Fotos da fazenda' })
  await expect(
    page
      .getByRole('heading', { name: 'A história de Renato Lermen' })
      .locator('xpath=following::*[@aria-label="Fotos da fazenda"]'),
  ).toHaveCount(1)
  await gallery.scrollIntoViewIfNeeded()
  const image = gallery.getByRole('img')
  await expect(image).toHaveCount(1)
  await expect(image).toHaveAccessibleName(descriptions[0])
  await expect(image).toBeInViewport()
  await gallery.getByRole('button', { name: 'Próxima foto' }).click()
  await expect(gallery.getByRole('status')).toContainText('Foto 2 de 111')
  await expect(image).toHaveAccessibleName(descriptions[1])
  await expect(image).toBeInViewport()
  await image.scrollIntoViewIfNeeded()
  await expect(image).toBeInViewport({ ratio: 0.9 })
  await expect
    .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0)

  await gallery.getByRole('button', { name: 'Foto anterior' }).click()
  await expect(image).toHaveAccessibleName(descriptions[0])

  const openThumbnails = gallery.getByRole('button', { name: 'Ver miniaturas' })
  await openThumbnails.click()
  const picker = page.getByRole('dialog', { name: 'Fotos da fazenda' })
  await expect(picker.getByRole('button', { name: /^Foto 1:/ })).toHaveAttribute(
    'aria-current',
    'true',
  )
  await picker.getByLabel('Intervalo de fotos').selectOption({ label: '109–111' })
  await picker.getByRole('button', { name: /^Foto 111:/ }).click()
  await expect(picker).toBeHidden()
  await expect(openThumbnails).toBeFocused()
  await expect(gallery.getByRole('status')).toContainText('Foto 111 de 111')
  await expect(image).toHaveCount(1)
  await expect(image).toHaveAccessibleName(descriptions[110])
})
