import { expect, test, type Page } from '@playwright/test'

async function settleImages(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready
    const images = Array.from(document.images)
    for (const image of images) image.loading = 'eager'
    await Promise.all(images.map(image => image.decode().catch(() => undefined)))
  })
  await expect(page.getByText('Atualizações em tempo real conectadas')).toBeAttached()
}

async function addItem(page: Page) {
  await page.goto('/nft/1')
  await expect(page.getByRole('heading', { name: 'Emerald Ape #042' })).toBeVisible()
  await page.getByRole('button', { name: 'Adicionar ao carrinho' }).click()
  await expect(page.getByRole('status')).toContainText('adicionado')
  await page.getByRole('link', { name: 'Ver carrinho' }).click()
}

test('regressão visual da página inicial', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('Emerald Ape #042')).toBeVisible()
  await expect(page.locator('.result-count')).toContainText('12 NFTs encontrados')
  await settleImages(page)
  await expect(page).toHaveScreenshot('inicio.png', { fullPage: true, animations: 'disabled' })
})

test('regressão visual do detalhe do NFT', async ({ page }) => {
  await page.goto('/nft/1')
  await expect(page.getByRole('heading', { name: 'Emerald Ape #042' })).toBeVisible()
  await expect(page.locator('.nft-related-grid .card').first()).toBeVisible()
  await settleImages(page)
  await expect(page).toHaveScreenshot('detalhe.png', { fullPage: true, animations: 'disabled' })
})

test('regressão visual do carrinho', async ({ page }) => {
  await addItem(page)
  await expect(page.getByText('1.206 ETH', { exact: true })).toBeVisible()
  if (page.viewportSize()!.width > 800) await expect(page.locator('.cart-recommendations .card').first()).toBeVisible()
  await settleImages(page)
  await expect(page).toHaveScreenshot('carrinho.png', { fullPage: true, animations: 'disabled' })
})

test('regressão visual do pagamento', async ({ page }) => {
  await page.goto('/carteiras')
  await page.getByLabel('E-mail', { exact: true }).fill('ana@kurio.test')
  await page.getByLabel('Senha', { exact: true }).fill('Kurio123!')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  const wallet = page.getByRole('region', { name: 'Carteira principal' })
  await wallet.getByLabel('Apelido da carteira').fill('Minha carteira')
  await wallet.getByLabel('Rede').selectOption('Ethereum')
  await wallet.getByLabel('Endereço da carteira').fill('0x1111111111111111111111111111111111111111')
  await wallet.getByLabel('Tipo de carteira').selectOption('MetaMask')
  await wallet.getByRole('button', { name: 'Salvar carteira principal' }).click()
  await expect(wallet.getByRole('status')).toHaveText('Carteira salva.')
  await addItem(page)
  await page.getByRole('link', { name: 'Conectar e finalizar' }).click()
  await expect(page.getByRole('heading', { name: 'Pagamento' })).toBeVisible()
  if (page.viewportSize()!.width <= 800) {
    await expect(page.getByRole('button', { name: 'Confirmar compra' })).toBeEnabled()
    await expect(page.getByText('1.206 ETH', { exact: false })).toBeVisible()
  } else {
    await expect(page.getByRole('button', { name: 'Conectar carteira simulada' })).toBeEnabled()
    await expect(page.locator('.checkout-summary').getByText('1.206 ETH', { exact: true })).toBeVisible()
  }
  await settleImages(page)
  await expect(page).toHaveScreenshot('pagamento.png', { fullPage: true, animations: 'disabled' })
})
