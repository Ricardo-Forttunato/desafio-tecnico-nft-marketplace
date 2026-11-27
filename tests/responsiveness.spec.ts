import { test, expect } from '@playwright/test'

test('catálogo permanece visível sem overflow em 390, 768 e 1440 pixels', async ({ page }) => {
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 1000 })
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Emerald Ape #042' })).toBeVisible()
    await expect.poll(() => page.locator('.card-image img').first().evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true)
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  }
})

test('rodapé apresenta quatro colunas no desktop e identifica inscrição indisponível', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/')
  const footer = page.getByRole('contentinfo')
  await expect(footer.getByRole('heading', { name: 'Antecipe-se ao próximo lançamento' })).toBeVisible()
  await expect(footer.getByLabel('Endereço para lançamentos')).toBeDisabled()
  await expect(footer.getByRole('button', { name: 'Enviar' })).toBeDisabled()
  await expect(footer.getByText('Indisponível nesta demonstração')).toBeVisible()
  await expect(footer.getByRole('heading', { name: 'Redes sociais' })).toBeVisible()
  const socialIcons = footer.locator('.footer-social img')
  await expect(socialIcons).toHaveCount(5)
  for (const icon of await socialIcons.all()) await expect(icon).toHaveJSProperty('naturalWidth', 32)
  await expect(footer.locator('.footer-intro > div')).toHaveCount(4)
  await expect(footer.locator('.footer-columns > div')).toHaveCount(4)
  await expect.poll(() => footer.locator('.footer-intro').evaluate(element => getComputedStyle(element).gridTemplateColumns.split(' ').length)).toBe(4)
})

test('fluxos de conta, detalhe, carrinho e pagamento não ultrapassam a tela', async ({ page }) => {
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 1000 })
    for (const [path, heading] of [['/entrar', 'Entrar'], ['/cadastro', 'Criar conta']] as const) {
      await page.goto(path)
      await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible()
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${path} em ${width}px`).toBe(true)
    }
  }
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
  await page.goto('/nft/1')
  await page.getByRole('button', { name: 'Adicionar ao carrinho' }).click()
  await expect(page.getByRole('status')).toContainText('adicionado')

  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 1000 })
    for (const [path, heading] of [['/nft/1', 'Emerald Ape #042'], ['/carrinho', 'Carrinho de NFTs'], ['/pagamento', 'Pagamento'], ['/perfil', 'Perfil do colecionador'], ['/carteiras', 'Carteiras']] as const) {
      await page.goto(path)
      await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible()
      if (path === '/pagamento') await expect(page.getByRole('combobox', { name: 'Rede', exact: true })).toBeVisible()
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${path} em ${width}px`).toBe(true)
    }
  }
  await page.goto('/pagamento')
  await page.getByRole('button', { name: 'Conectar carteira simulada' }).click()
  await page.getByRole('button', { name: 'Revisar compra' }).click()
  await page.getByRole('button', { name: 'Confirmar compra' }).click()
  await expect(page.getByRole('heading', { name: 'Compra confirmada' })).toBeVisible()
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 1000 })
    await expect(page.getByRole('heading', { name: 'Compra confirmada' })).toBeVisible()
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `recibo em ${width}px`).toBe(true)
  }
})
