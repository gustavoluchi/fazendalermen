import { expect, test } from '@playwright/test'

test('lê a história das Fazendas Lermen e de Renato', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/fazenda')
  await expect(page).toHaveURL(/\/a-fazenda$/)
  const article = page.getByRole('article')
  const history = article.getByRole('heading', { name: 'A história da Fazenda Lermen' })
  await history.scrollIntoViewIfNeeded()
  await expect(history).toBeVisible()
  await expect(article.getByText('Fazenda Lermen I — Cachoeira do Sul')).toBeVisible()
  await expect(article.getByText(/26 de outubro de 1970/)).toBeVisible()
  await expect(article.getByText('Fazenda Lermen II — Pantano Grande')).toBeVisible()
  await expect(article.getByText(/26 de maio de 1986/)).toBeVisible()
  await expect(article.getByText(/Caixa Econômica Estadual/)).toBeVisible()
  await expect(article.getByText(/central de inseminação artificial bovina/)).toBeVisible()
  await expect(
    article.getByRole('heading', {
      name: /Bovinos Angus|Gado Angus|Ovinos Texel|Cavalo Crioulo|Agricultura/,
    }),
  ).toHaveCount(0)
  const story = article.getByRole('heading', { name: 'A história de Renato Lermen' })
  await story.scrollIntoViewIfNeeded()
  await expect(story).toBeVisible()
  await expect(article.getByText(/21 de fevereiro de 1957, em Marcelino Ramos/)).toBeVisible()
  await expect(article.getByText(/NCCCC de 2002 a 2004/)).toBeVisible()
})

test('mostra as quatro atividades com descrições curtas na página inicial', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  const agriculture = page.getByRole('heading', { name: 'Agricultura: Arroz e Soja' })
  await agriculture.scrollIntoViewIfNeeded()
  await expect(agriculture).toBeVisible()
  await expect(page.getByText('Plantio de arroz e soja.', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Bovinos Angus & Red Angus PO' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Ovinos Texel — Afixo REAL' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Cavalo Crioulo — Afixo GILAR' })).toBeVisible()
  await expect(page.getByText(/precocidade sexual|arroz irrigado/)).toHaveCount(0)
})
