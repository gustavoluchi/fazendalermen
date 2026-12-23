import { expect, test } from '@playwright/test'
import photoDescriptions from '../../src/components/farmPhotos.json'

for (const width of [1280, 390]) {
  test(`galeria da fazenda em ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 800 })
    const descriptions = Object.values(photoDescriptions)
    await page.goto('/a-fazenda')
    const article = page.locator('article')
    await expect(article.locator('[data-slot=carousel-item] img')).toHaveCount(descriptions.length)
    await expect(article.getByText(/Ver animais disponíveis|Falar com Renato Lermen/)).toHaveCount(
      0,
    )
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
    await expect(image).toHaveAccessibleName(photoDescriptions['009_1368988611895630.jpg'])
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

    const picker = gallery.getByRole('list', { name: 'Miniaturas' })
    const previous = gallery.getByRole('button', { name: 'Página anterior de miniaturas' })
    const next = gallery.getByRole('button', { name: 'Próxima página de miniaturas' })
    await expect(picker.getByRole('button')).toHaveCount(10)
    await expect(picker.getByRole('button', { name: /^Foto 1:/ })).toHaveAttribute(
      'aria-current',
      'true',
    )
    await expect(previous).toBeDisabled()
    await next.click()
    await expect(picker.getByRole('button', { name: /^Foto 11:/ })).toBeVisible()
    await expect(image).toHaveAccessibleName(descriptions[0])
    await previous.click()
    const tenth = picker.getByRole('button', { name: /^Foto 10:/ })
    const eleventh = picker.getByRole('button', { name: /^Foto 11:/ })
    await tenth.click()
    await expect(image).toHaveAccessibleName(descriptions[9])
    await page.keyboard.press('ArrowRight')
    await expect(image).toHaveAccessibleName(descriptions[10])
    await expect(gallery.getByText(/\b2 \/ 12$/)).toBeVisible()
    await expect(eleventh).toHaveAttribute('aria-current', 'true')
    await expect(eleventh).toBeFocused()
    await page.keyboard.press('ArrowLeft')
    await expect(tenth).toBeFocused()
    await expect(tenth).toHaveAttribute('aria-current', 'true')
    await expect(previous).toBeDisabled()
    await gallery.getByRole('button', { name: 'Próxima foto' }).click()
    await expect(eleventh).toHaveAttribute('aria-current', 'true')
    for (let i = 2; i < 12; i++) await next.click()
    await expect(next).toBeDisabled()
    await expect(picker.getByRole('button')).toHaveCount(1)
    await picker.getByRole('button', { name: /^Foto 111:/ }).click()
    await expect(gallery.getByRole('status')).toContainText('Foto 111 de 111')
    await expect(image).toHaveAccessibleName(descriptions[110])
  })
}
