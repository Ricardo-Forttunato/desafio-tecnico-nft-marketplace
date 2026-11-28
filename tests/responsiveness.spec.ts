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

test('hero e barra mobile se ajustam à largura sem cortar texto ou abrir vão', async ({ page }) => {
  for (const width of [320, 390, 414, 480]) {
    await page.setViewportSize({ width, height: 896 })
    await page.goto('/')
    const hero = page.locator('.home-page .hero')
    const copy = hero.locator('div').first()
    const art = hero.locator('.hero-art')
    await expect(hero).toBeVisible()
    if (width === 414) {
      const box = await hero.boundingBox()
      expect(box?.width).toBe(366)
      expect(box?.height).toBe(190)
    }
    const measurements = await page.evaluate(() => {
      const hero = document.querySelector<HTMLElement>('.home-page .hero')!
      const copy = hero.querySelector<HTMLElement>(':scope > div:first-child')!
      const text = [...copy.querySelectorAll<HTMLElement>('h1, p, a')].filter(element => getComputedStyle(element).display !== 'none')
      const heroBox = hero.getBoundingClientRect()
      const copyBox = copy.getBoundingClientRect()
      const imageBox = hero.querySelector<HTMLElement>('.hero-art')!.getBoundingClientRect()
      const navBox = document.querySelector<HTMLElement>('.mobile-navigation')!.getBoundingClientRect()
      return { textInside: text.every(element => { const box = element.getBoundingClientRect(); return box.left >= heroBox.left && box.right <= copyBox.right + 1 && box.bottom <= heroBox.bottom }), separate: copyBox.right <= imageBox.left + 1, navBottom: navBox.bottom, viewport: innerHeight }
    })
    expect(measurements.textInside, `texto no hero em ${width}px`).toBe(true)
    expect(measurements.separate, `texto e imagem em ${width}px`).toBe(true)
    expect(measurements.navBottom).toBe(measurements.viewport)
    await expect(copy).toBeVisible()
    await expect(art).toBeVisible()
    const bottomOpaque = await page.evaluate(async width => {
      const image = new Image()
      image.src = '/assets/icons/mobile-nav-background.svg'
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = 135
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0, width, 135)
      return [2, Math.floor(width / 2), width - 3].every(x => context.getImageData(x, 133, 1, 1).data[3] > 250)
    }, width)
    expect(bottomOpaque, `fundo da barra em ${width}px`).toBe(true)
  }
})

test('navegação mobile permanece centralizada e não cobre o fim do rodapé', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  const navigation = page.getByRole('navigation', { name: 'Navegação mobile' })
  await expect(navigation.locator('a, button')).toHaveCount(5)
  await expect(navigation.getByRole('button', { name: 'Sair' })).toHaveCount(0)
  const centered = await navigation.locator('.mobile-navigation-center').evaluate(element => {
    const bounds = element.getBoundingClientRect()
    return Math.abs(bounds.left + bounds.width / 2 - innerWidth / 2) < 1
  })
  expect(centered).toBe(true)
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await expect.poll(async () => {
    const footer = await page.locator('footer > small').boundingBox()
    const nav = await navigation.boundingBox()
    return !!footer && !!nav && footer.y + footer.height <= nav.y
  }).toBe(true)
  await expect.poll(() => navigation.evaluate(element => getComputedStyle(element).backgroundImage)).toContain('linear-gradient')
  const footerGroup = page.locator('footer details').first()
  await expect(footerGroup).not.toHaveAttribute('open', '')
  await footerGroup.locator('summary').click()
  await expect(footerGroup).toHaveAttribute('open', '')
})

test('fluxos de conta, detalhe, carrinho e pagamento não ultrapassam a tela', async ({ page }) => {
  test.setTimeout(60000)
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 1000 })
    for (const [path, heading] of [['/entrar', 'Entrar'], ['/cadastro', width <= 800 ? 'Criar perfil de colecionador' : 'Criar conta']] as const) {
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
      if (path === '/pagamento') await expect(width <= 800 ? page.getByRole('button', { name: 'Confirmar compra' }) : page.getByRole('combobox', { name: 'Rede', exact: true })).toBeVisible()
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
