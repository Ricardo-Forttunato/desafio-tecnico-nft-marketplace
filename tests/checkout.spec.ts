import { test, expect, type Page } from '@playwright/test'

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
  await page.getByRole('link', { name: 'Continuar para pagamento' }).click()
  await expect(page.getByRole('heading', { name: 'Pagamento' })).toBeVisible()
  await page.getByRole('button', { name: 'Conectar carteira simulada' }).click()
  await expect(page.getByRole('status')).toHaveText('Carteira conectada (simulação).')
  await page.getByRole('button', { name: 'Revisar compra' }).click()
}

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
  await expect(page.getByText('Atualizações em tempo real conectadas')).toBeVisible()
  await page.evaluate(async () => {
    await fetch('/api/__mock/nft', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: '1', price: '2.5', available: 0 }) })
  })
  await expect(page.getByText('A quantidade solicitada excede a disponibilidade. Ajuste o carrinho antes de continuar.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Confirmar compra' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Revisar compra' })).toBeDisabled()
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
  await expect(page.getByText('Os dados mudaram. Revise a compra novamente.')).toBeVisible()
  await page.getByRole('button', { name: 'Revisar compra' }).click()
  await page.getByRole('button', { name: 'Confirmar compra' }).click()
  await expect(page.getByRole('heading', { name: 'Pedido pendente' })).toBeVisible()
  await page.getByRole('button', { name: 'Sair' }).click()
  await expect(page.getByRole('banner').getByRole('link', { name: 'Entrar' })).toBeVisible()
  await page.getByRole('banner').getByRole('link', { name: 'Entrar' }).click()
  await page.getByLabel('E-mail', { exact: true }).fill('bruno@kurio.test')
  await page.getByLabel('Senha', { exact: true }).fill('Kurio123!')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Sair' })).toBeVisible()
  await page.goto('/nft/1')
  await expect(page.getByText('Disponibilidade: 0 edições')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Adicionar ao carrinho' })).toBeDisabled()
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
