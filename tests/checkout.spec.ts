import { test, expect, type Page } from '@playwright/test'

const mobile = (page: Page) => page.viewportSize()!.width <= 800
async function reviewPurchase(page: Page) {
  if (mobile(page)) {
    await page.getByRole('button', { name: 'Confirmar compra' }).click()
    await expect(page.getByRole('dialog', { name: 'Revise seu pedido' })).toBeVisible()
  } else {
    const connect = page.getByRole('button', { name: 'Conectar carteira simulada' })
    await expect(page.getByRole('button', { name: /^(Conectar carteira simulada|Desconectar carteira)$/ })).toBeVisible()
    if (await connect.isVisible()) await connect.click()
    await page.getByRole('button', { name: 'Revisar compra' }).click()
  }
}

async function prepare(page: Page) {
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
  await page.getByRole('link', { name: 'Ver carrinho' }).click()
  await page.getByRole('link', { name: 'Conectar e finalizar' }).click()
  await expect(page.getByRole('heading', { name: 'Pagamento' })).toBeVisible()
  await reviewPurchase(page)
}

test('valida dados do colecionador antes da revisão e permite corrigir', async ({ page }) => {
  await prepare(page)
  if (mobile(page)) await page.getByRole('button', { name: 'Editar dados do colecionador' }).click()
  const name = page.getByLabel('Nome de exibição')
  const email = page.getByLabel('E-mail', { exact: true })
  await name.fill('  ')
  await email.fill('ana@invalido')
  await page.getByRole('button', { name: mobile(page) ? 'Salvar dados' : 'Revisar compra' }).click()
  await expect(name).toHaveAttribute('aria-invalid', 'true')
  await expect(email).toHaveAttribute('aria-invalid', 'true')
  await expect(page.getByText('Informe um nome com pelo menos 2 caracteres.')).toBeVisible()
  await expect(page.getByText('Informe um e-mail válido.')).toBeVisible()
  await name.fill('Ana')
  await email.fill('ana@kurio.test')
  if (mobile(page)) await page.getByRole('button', { name: 'Salvar dados' }).click()
  await reviewPurchase(page)
  await expect(page.getByText('Ana · ana@kurio.test')).toBeVisible()
})

test('alterar dados após revisão exige nova revisão', async ({ page }) => {
  await prepare(page)
  await expect(page.getByRole('button', { name: 'Confirmar compra' })).toBeVisible()
  if (mobile(page)) await page.getByRole('button', { name: 'Editar dados do colecionador' }).click()
  await page.getByLabel('Nome de exibição').fill('Outro nome')
  if (mobile(page)) await page.getByRole('button', { name: 'Salvar dados' }).click()
  else await expect(page.getByRole('button', { name: 'Confirmar compra' })).toHaveCount(0)
  await reviewPurchase(page)
  await expect(page.getByText('Outro nome · ana@kurio.test')).toBeVisible()
})

test('pagamento reúne cotação, cupom e carteira abaixo dos NFTs', async ({ page }) => {
  await prepare(page)
  if (mobile(page)) {
    const review = page.getByRole('dialog', { name: 'Revise seu pedido' })
    await expect(review.getByText('Emerald Ape #042 × 1', { exact: false })).toBeVisible()
    await expect(review.getByText('Taxa de rede')).toBeVisible()
    await expect(review.getByText('1.206 ETH')).toBeVisible()
    return
  }
  const summary = page.locator('.checkout-summary')
  await expect(summary.getByRole('link', { name: 'Aplique aqui' })).toHaveAttribute('href', '/carrinho')
  await expect(summary.getByText('Desconto do lançamento')).toBeVisible()
  await expect(summary.getByText('Taxa estimada')).toBeVisible()
  await expect(summary.getByRole('heading', { name: 'Carteira e rede' })).toBeVisible()
  await expect(summary.getByRole('button', { name: 'Confirmar compra' })).toBeVisible()
  const positions = await summary.evaluate(element => ({
    item: element.querySelector('.checkout-item')!.getBoundingClientRect().top,
    quote: element.querySelector('.quote')!.getBoundingClientRect().top,
    wallet: element.querySelector('.checkout-wallet-controls')!.getBoundingClientRect().top,
  }))
  expect(positions.item).toBeLessThan(positions.quote)
  expect(positions.quote).toBeLessThan(positions.wallet)
})

test('dados complementares do colecionador sobrevivem à atualização e ficam no pedido', async ({ page }) => {
  await prepare(page)
  if (mobile(page)) await page.getByRole('button', { name: 'Editar dados do colecionador' }).click()
  await page.getByLabel('Nome de usuário').fill('colecionadora')
  await page.getByLabel('Observação do colecionador (opcional)').fill('Minha primeira coleção')
  if (mobile(page)) await page.getByRole('button', { name: 'Salvar dados' }).click()
  await page.reload()
  if (mobile(page)) { await reviewPurchase(page); await page.getByRole('button', { name: 'Editar dados do colecionador' }).click() }
  await expect(page.getByLabel('Nome de usuário')).toHaveValue('colecionadora')
  await expect(page.getByLabel('Observação do colecionador (opcional)')).toHaveValue('Minha primeira coleção')
  if (mobile(page)) await page.getByRole('button', { name: 'Salvar dados' }).click()
  else await expect(page.getByLabel('Endereço da carteira')).toHaveValue('0x1111111111111111111111111111111111111111')
  await reviewPurchase(page)
  await page.getByRole('button', { name: 'Confirmar compra' }).click()
  await expect(page.getByRole('heading', { name: 'Compra confirmada' })).toBeVisible()
  const collector = await page.evaluate(async () => {
    const id = location.pathname.split('/').pop()
    const response = await fetch(`/api/orders/${id}`)
    return (await response.json()).collector
  })
  expect(collector).toMatchObject({ username: 'colecionadora', notes: 'Minha primeira coleção' })
})

test('seleção de rede usa carteira cadastrada e exige reconexão', async ({ page, isMobile }) => {
  await prepare(page)
  await page.goto('/carteiras')
  const wallet = page.getByRole('region', { name: 'Carteira secundária' })
  await wallet.getByLabel('Apelido da carteira').fill('Carteira Polygon')
  await wallet.getByLabel('Rede').selectOption('Polygon')
  await wallet.getByLabel('Endereço da carteira').fill('0x2222222222222222222222222222222222222222')
  await wallet.getByLabel('Tipo de carteira').selectOption('MetaMask')
  await wallet.getByRole('button', { name: 'Salvar carteira secundária' }).click()
  await expect(wallet.getByRole('status')).toHaveText('Carteira salva.')
  await page.goto('/pagamento')
  if (isMobile) {
    await page.getByRole('radio', { name: /Carteira Polygon/ }).check()
    await expect(page.getByRole('radio', { name: /Carteira Polygon/ })).toBeChecked()
    await reviewPurchase(page)
    await expect(page.getByRole('dialog', { name: 'Revise seu pedido' })).toContainText('Carteira Polygon · Polygon')
    return
  }
  await expect(page.getByRole('combobox', { name: 'Rede', exact: true })).toHaveValue('Ethereum')
  await page.getByRole('combobox', { name: 'Rede', exact: true }).selectOption('Polygon')
  await expect(page.getByRole('combobox', { name: 'Carteira', exact: true })).toHaveValue('secondary')
  if (!isMobile) await expect(page.getByRole('radio', { name: /Carteira Polygon/ })).toBeChecked()
  await expect(page.getByRole('button', { name: 'Revisar compra' })).toBeDisabled()
  await page.getByRole('button', { name: 'Conectar carteira simulada' }).click()
  await expect(page.getByRole('button', { name: 'Revisar compra' })).toBeEnabled()
})

test('cartões de carteira no mobile selecionam a carteira cadastrada e exigem reconexão', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Os cartões são exibidos no layout mobile.')
  await prepare(page)
  await page.goto('/carteiras')
  const secondary = page.getByRole('region', { name: 'Carteira secundária' })
  await secondary.getByLabel('Apelido da carteira').fill('Reserva Polygon')
  await secondary.getByLabel('Rede').selectOption('Polygon')
  await secondary.getByLabel('Endereço da carteira').fill('0x2222222222222222222222222222222222222222')
  await secondary.getByLabel('Tipo de carteira').selectOption('MetaMask')
  await secondary.getByRole('button', { name: 'Salvar carteira secundária' }).click()
  await expect(secondary.getByRole('status')).toHaveText('Carteira salva.')
  await page.goto('/pagamento')
  const cards = page.getByRole('group', { name: 'Selecionar carteira cadastrada' })
  await expect(cards.getByRole('radio', { name: /Minha carteira/ })).toBeChecked()
  await cards.getByRole('radio', { name: /Reserva Polygon/ }).check()
  await expect(cards.getByRole('radio', { name: /Reserva Polygon/ })).toBeChecked()
  await expect(page.getByText('Carteira selecionada')).toBeVisible()
  await reviewPurchase(page)
  await expect(page.getByRole('dialog', { name: 'Revise seu pedido' })).toContainText('Reserva Polygon · Polygon')
})

test('pagamento mobile apresenta provedores cadastrados e recupera conexão recusada', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Fluxo específico do pagamento mobile.')
  await prepare(page)
  await page.goto('/pagamento')
  const providers = page.getByRole('group', { name: 'Tipo de carteira cadastrada' })
  await expect(providers.getByRole('radio', { name: /MetaMask/ })).toBeChecked()
  await expect(providers.getByRole('radio', { name: /WalletConnect/ })).toBeDisabled()
  await expect(providers.getByRole('radio', { name: /Coinbase/ })).toBeDisabled()
  await page.evaluate(() => localStorage.setItem('kurio:scenario:wallet-refused', '1'))
  await page.getByRole('button', { name: 'Confirmar compra' }).click()
  await expect(page.getByRole('alert')).toContainText('Conexão recusada')
  await expect(page.getByRole('dialog', { name: 'Revise seu pedido' })).toHaveCount(0)
  await page.evaluate(() => localStorage.removeItem('kurio:scenario:wallet-refused'))
  await reviewPurchase(page)
  await expect(page.getByRole('dialog', { name: 'Revise seu pedido' })).toBeVisible()
})

test('compra confirmada gera recibo persistente e esvazia apenas o comprado', async ({ page }) => {
  await prepare(page)
  await page.getByRole('button', { name: 'Confirmar compra' }).click()
  await expect(page.getByRole('heading', { name: 'Compra confirmada' })).toBeVisible()
  await expect(page.getByText('O estado de um pedido foi atualizado.')).toBeVisible()
  await expect(page.getByText('1.206 ETH', { exact: true })).toBeVisible()
  await expect(page.getByText(/Transação simulada:/)).toBeVisible()
  await page.evaluate(async () => {
    await fetch('/api/__mock/nft', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: '1', price: '3.5', available: 9 }) })
  })
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Compra confirmada' })).toBeVisible()
  await expect(page.getByText('1.206 ETH', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Voltar ao carrinho' }).click()
  await expect(page.getByText('Seu carrinho está vazio.')).toBeVisible()
  await page.goto('/nft/1')
  await expect(page.getByText('Disponibilidade: 9 edições')).toBeVisible()
  await page.reload()
  await expect(page.getByText('Disponibilidade: 9 edições')).toBeVisible()
})

test('cliques repetidos na confirmação não criam pedidos duplicados', async ({ page }) => {
  await prepare(page)
  let requests = 0
  page.on('request', request => { if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/orders') requests++ })
  await page.getByRole('button', { name: 'Confirmar compra' }).dblclick({ delay: 10 })
  await expect(page.getByRole('heading', { name: 'Compra confirmada' })).toBeVisible()
  expect(requests).toBe(1)
  await page.goto('/nft/1')
  await expect(page.getByText('Disponibilidade: 9 edições')).toBeVisible()
})

test('compra de edições distintas reserva e registra cada edição', async ({ page }) => {
  await prepare(page)
  await page.goto('/nft/1')
  await page.getByRole('button', { name: /1\/10/ }).click()
  await page.getByRole('button', { name: 'Aumentar quantidade', exact: true }).click()
  await page.getByRole('button', { name: 'Adicionar ao carrinho' }).click()
  await expect(page.getByRole('status')).toContainText('adicionado')
  await page.getByRole('link', { name: 'Ver carrinho' }).click()
  await page.getByRole('link', { name: 'Conectar e finalizar' }).click()
  await reviewPurchase(page)
  await page.getByRole('button', { name: 'Confirmar compra' }).click()
  await expect(page.getByRole('heading', { name: 'Compra confirmada' })).toBeVisible()
  await expect(page.getByText('Edição 1/10', { exact: false })).toBeVisible()
  await expect(page.getByText('Edição 1/50', { exact: false })).toBeVisible()
  await page.goto('/nft/1')
  await expect(page.getByText('Disponibilidade: 9 edições')).toBeVisible()
  await page.getByRole('button', { name: /1\/10/ }).click()
  await expect(page.getByText('Disponibilidade: 1 edições')).toBeVisible()
})

test('recusa preserva itens no carrinho', async ({ page }) => {
  await prepare(page)
  await page.evaluate(() => localStorage.setItem('kurio:scenario:payment-declined', '1'))
  await page.getByRole('button', { name: 'Confirmar compra' }).click()
  await expect(page.getByRole('heading', { name: 'Pagamento recusado' })).toBeVisible()
  await page.getByRole('link', { name: 'Voltar ao carrinho' }).click()
  await expect(page.getByText('Emerald Ape #042')).toBeVisible()
  await page.goto('/nft/1')
  await expect(page.getByText('Disponibilidade: 10 edições')).toBeVisible()
})

test('cotação desatualizada exige revisão', async ({ page }) => {
  await prepare(page)
  await page.evaluate(async () => { await fetch('/api/cart/1', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ quantity: 2 }) }) })
  await page.getByRole('button', { name: 'Confirmar compra' }).click()
  await expect(page.getByRole('alert')).toContainText('cotação mudou')
  await expect(page.getByRole('heading', { name: 'Revise seu pedido' })).toHaveCount(0)
})

test('atualização por Socket.IO exige nova revisão e bloqueia edição esgotada', async ({ page }) => {
  await prepare(page)
  await expect(page.getByText('Atualizações em tempo real conectadas')).toBeAttached()
  await page.evaluate(async () => {
    await fetch('/api/__mock/nft', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: '1', price: '2.5', available: 0 }) })
  })
  const unavailable = mobile(page) ? page.getByRole('dialog', { name: 'Revise seu pedido' }) : page
  await expect(unavailable.getByText('A quantidade solicitada excede a disponibilidade. Ajuste o carrinho antes de continuar.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Confirmar compra' })).toBeDisabled()
  if (!mobile(page)) await expect(page.getByRole('button', { name: 'Revisar compra' })).toBeDisabled()
})

test('timeout recupera a mesma tentativa após refresh', async ({ page }) => {
  test.setTimeout(45000)
  await prepare(page)
  await page.evaluate(() => localStorage.setItem('kurio:scenario:order-timeout-once', '1'))
  await page.getByRole('button', { name: 'Confirmar compra' }).click()
  await expect(page.getByRole('alert')).toContainText('recuperar esta tentativa', { timeout: 15000 })
  await page.reload()
  await page.getByRole('button', { name: 'Recuperar pedido' }).click()
  await expect(page.getByRole('heading', { name: 'Compra confirmada' })).toBeVisible()
  await expect(page.getByText('Emerald Ape #042 × 1 · 1.19 ETH cada')).toBeVisible()
  await page.goto('/nft/1')
  await expect(page.getByText('Disponibilidade: 9 edições')).toBeVisible()
})

test('estoque fica reservado durante pedido pendente e retorna após recusa', async ({ page }) => {
  test.setTimeout(45000)
  await prepare(page)
  await page.evaluate(() => {
    localStorage.setItem('kurio:scenario:payment-declined', '1')
    localStorage.setItem('kurio:scenario:pending-duration-ms', '6000')
  })
  await page.getByRole('button', { name: 'Confirmar compra' }).click()
  await expect(page.getByRole('heading', { name: 'Pedido pendente' })).toBeVisible()
  const orderUrl = page.url()
  await page.goto('/nft/1')
  await expect(page.getByText('Disponibilidade: 9 edições')).toBeVisible()
  await page.goto(orderUrl)
  await expect(page.getByRole('heading', { name: 'Pagamento recusado' })).toBeVisible({ timeout: 12000 })
  await page.goto('/nft/1')
  await expect(page.getByText('Disponibilidade: 10 edições')).toBeVisible()
})

test('outra conta não consegue adicionar edição reservada', async ({ page }) => {
  test.setTimeout(45000)
  await prepare(page)
  await page.evaluate(async () => {
    localStorage.setItem('kurio:scenario:pending-duration-ms', '12000')
    await fetch('/api/__mock/nft', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: '1', price: '1.19', available: 1 }) })
  })
  await expect(page.getByText(mobile(page) ? 'Os dados mudaram. Feche e revise a compra novamente.' : 'Os dados mudaram. Revise a compra novamente.')).toBeVisible()
  if (mobile(page)) await page.getByRole('button', { name: 'Fechar revisão' }).click()
  await reviewPurchase(page)
  await page.getByRole('button', { name: 'Confirmar compra' }).click()
  await expect(page.getByRole('heading', { name: 'Pedido pendente' })).toBeVisible()
  await page.getByRole('button', { name: 'Sair' }).click()
  await expect(page.getByRole('banner').getByRole('link', { name: 'Entrar' })).toBeVisible()
  await page.getByRole('banner').getByRole('link', { name: 'Entrar' }).click()
  await page.getByLabel('E-mail', { exact: true }).fill('bruno@kurio.test')
  await page.getByLabel('Senha', { exact: true }).fill('Kurio123!')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page).not.toHaveURL(/\/entrar/)
  if (mobile(page) && new URL(page.url()).pathname === '/') await expect(page.getByRole('navigation', { name: 'Navegação mobile' }).getByRole('link', { name: 'Meu perfil' })).toBeVisible()
  else await expect(page.getByRole('button', { name: 'Sair' })).toBeVisible()
  await page.goto('/nft/1')
  await expect(page.getByText('Disponibilidade: 0 edições')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Adicionar ao carrinho' })).toBeDisabled()
})

test('expiração no pagamento preserva dados e permite retomar após login', async ({ page }) => {
  await prepare(page)
  if (mobile(page)) await page.getByRole('button', { name: 'Editar dados do colecionador' }).click()
  await page.getByLabel('Nome de exibição').fill('Ana em revisão')
  await page.getByLabel('E-mail', { exact: true }).fill('contato@example.test')
  if (mobile(page)) { await page.getByRole('button', { name: 'Salvar dados' }).click(); await page.reload(); await expect(page.getByRole('heading', { name: 'Pagamento' })).toBeVisible() }
  await page.evaluate(async () => { await fetch('/api/__mock/expire-session', { method: 'POST' }) })
  if (mobile(page)) await page.getByRole('button', { name: 'Confirmar compra' }).click()
  else { await page.getByRole('button', { name: 'Desconectar carteira' }).click(); await page.getByRole('button', { name: 'Conectar carteira simulada' }).click() }
  await expect(page).toHaveURL(/\/entrar/)
  await expect(page.getByText('Sua sessão expirou. Entre novamente para continuar.')).toBeVisible()
  await page.getByLabel('E-mail', { exact: true }).fill('ana@kurio.test')
  await page.getByLabel('Senha', { exact: true }).fill('Kurio123!')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page).toHaveURL(/\/pagamento/)
  if (mobile(page)) { await reviewPurchase(page); await page.getByRole('button', { name: 'Editar dados do colecionador' }).click() }
  await expect(page.getByLabel('Nome de exibição')).toHaveValue('Ana em revisão')
  await expect(page.getByLabel('E-mail', { exact: true })).toHaveValue('contato@example.test')
  if (mobile(page)) await page.getByRole('button', { name: 'Salvar dados' }).click()
  else { const item = page.locator('.checkout-item').filter({ hasText: 'Emerald Ape #042' }); await expect(item).toContainText('1 × 1.19 ETH') }
  await reviewPurchase(page)
  await page.getByRole('button', { name: 'Confirmar compra' }).click()
  await expect(page.getByRole('heading', { name: 'Compra confirmada' })).toBeVisible()
})

test('rascunho de pagamento não aparece quando outra conta entra', async ({ page }) => {
  await prepare(page)
  if (mobile(page)) await page.getByRole('button', { name: 'Editar dados do colecionador' }).click()
  await page.getByLabel('Nome de exibição').fill('Dados privados de Ana')
  if (mobile(page)) { await page.getByRole('button', { name: 'Salvar dados' }).click(); await page.reload(); await expect(page.getByRole('heading', { name: 'Pagamento' })).toBeVisible() }
  await page.evaluate(async () => { await fetch('/api/__mock/expire-session', { method: 'POST' }) })
  if (mobile(page)) await page.getByRole('button', { name: 'Confirmar compra' }).click()
  else { await page.getByRole('button', { name: 'Desconectar carteira' }).click(); await page.getByRole('button', { name: 'Conectar carteira simulada' }).click() }
  await expect(page).toHaveURL(/\/entrar/)
  await page.getByLabel('E-mail', { exact: true }).fill('bruno@kurio.test')
  await page.getByLabel('Senha', { exact: true }).fill('Kurio123!')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page).toHaveURL(/\/pagamento/)
  await expect(page.getByText('Seu carrinho está vazio.')).toBeVisible()
  await expect(page.getByText('Dados privados de Ana')).toHaveCount(0)
})

test('expiração no envio preserva a chave da tentativa', async ({ page }) => {
  await prepare(page)
  await page.evaluate(() => localStorage.setItem('kurio:scenario:expire-on-next-order', '1'))
  await page.getByRole('button', { name: 'Confirmar compra' }).click()
  await expect(page).toHaveURL(/\/entrar/)
  await page.getByLabel('E-mail', { exact: true }).fill('ana@kurio.test')
  await page.getByLabel('Senha', { exact: true }).fill('Kurio123!')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page).toHaveURL(/\/pagamento/)
  await page.getByRole('button', { name: 'Recuperar pedido' }).click()
  await expect(page.getByRole('heading', { name: 'Compra confirmada' })).toBeVisible()
  await page.goto('/nft/1')
  await expect(page.getByText('Disponibilidade: 9 edições')).toBeVisible()
})

test('expiração durante pedido pendente retoma o mesmo pedido', async ({ page }) => {
  test.setTimeout(45000)
  await prepare(page)
  await page.evaluate(() => localStorage.setItem('kurio:scenario:pending-duration-ms', '7000'))
  await page.getByRole('button', { name: 'Confirmar compra' }).click()
  await expect(page.getByRole('heading', { name: 'Pedido pendente' })).toBeVisible()
  const orderUrl = page.url()
  await page.evaluate(async () => { await fetch('/api/__mock/expire-session', { method: 'POST' }) })
  await expect(page).toHaveURL(/\/entrar/, { timeout: 10000 })
  await page.getByLabel('E-mail', { exact: true }).fill('ana@kurio.test')
  await page.getByLabel('Senha', { exact: true }).fill('Kurio123!')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page).toHaveURL(orderUrl)
  await expect(page.getByRole('heading', { name: 'Compra confirmada' })).toBeVisible({ timeout: 12000 })
})

test('pedido pendente é retomado após refresh e desconexão sem nova compra', async ({ page }) => {
  test.setTimeout(45000)
  await prepare(page)
  await page.evaluate(() => localStorage.setItem('kurio:scenario:pending-duration-ms', '9000'))
  await page.getByRole('button', { name: 'Confirmar compra' }).click()
  await expect(page.getByRole('heading', { name: 'Pedido pendente' })).toBeVisible()
  const orderUrl = page.url()
  await expect(page.getByRole('heading', { name: 'Compra confirmada' })).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Pedido pendente' })).toBeVisible()
  await page.goto('/pagamento')
  await expect(page.getByRole('heading', { name: 'Pedido em andamento' })).toBeVisible()
  await page.getByRole('button', { name: 'Acompanhar pedido' }).click()
  await expect(page).toHaveURL(orderUrl)
  await page.evaluate(async () => { await fetch('/api/__mock/disconnect', { method: 'POST' }) })
  await expect(page.getByRole('heading', { name: 'Compra confirmada' })).toBeVisible({ timeout: 15000 })
  await expect(page).toHaveURL(orderUrl)
  await page.getByRole('link', { name: 'Voltar ao carrinho' }).click()
  await expect(page.getByText('Seu carrinho está vazio.')).toBeVisible()
})

test('chave idempotente recupera o mesmo pedido e rejeita conteúdo diferente', async ({ page }) => {
  await prepare(page)
  await page.evaluate(() => localStorage.setItem('kurio:scenario:pending-duration-ms', '9000'))
  const [response] = await Promise.all([
    page.waitForResponse(res => res.url().endsWith('/api/orders') && res.request().method() === 'POST'),
    page.getByRole('button', { name: 'Confirmar compra' }).click(),
  ])
  const first = await response.json() as { id: string; status: string }
  expect(first.status).toBe('pending')
  const body = response.request().postData()!
  const key = response.request().headers()['idempotency-key']
  const replay = await page.evaluate(async ({ body, key }) => {
    const send = (payload: string) => fetch('/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key }, body: payload })
    const duplicate = await send(body)
    const duplicateBody = await duplicate.json()
    const changed = JSON.parse(body)
    changed.collector.name = 'Outro nome'
    const conflict = await send(JSON.stringify(changed))
    return { duplicateStatus: duplicate.status, id: duplicateBody.id, conflictStatus: conflict.status }
  }, { body, key })
  expect(replay).toEqual({ duplicateStatus: 200, id: first.id, conflictStatus: 409 })
  await expect(page.getByRole('heading', { name: 'Pedido pendente' })).toBeVisible()
})
