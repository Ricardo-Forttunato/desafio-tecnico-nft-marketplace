import { expect, test, type Page } from '@playwright/test'

async function scenario(page: Page, mode: string, path = '/api/nfts') {
  const status = await page.evaluate(async ({ mode, path }) => (await fetch('/api/__mock/scenario', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode, path }),
  })).status, { mode, path })
  expect(status).toBe(200)
}

test('mostra carregamento lento e recupera após falha de conexão', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('Emerald Ape #042')).toBeVisible()
  await scenario(page, 'slow')
  await page.reload()
  await expect(page.getByLabel('Carregando catálogo')).toBeVisible()
  await expect(page.getByText('Emerald Ape #042')).toBeVisible()
  await scenario(page, 'offline')
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('Não foi possível carregar os NFTs.')
  await scenario(page, 'normal')
  await page.getByRole('button', { name: 'Tentar novamente' }).click()
  await expect(page.getByText('Emerald Ape #042')).toBeVisible()
})

test('resposta inesperada ao retornar à aba mostra erro e permite recuperar', async ({ page, context }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('/')
  await expect(page.getByText('Emerald Ape #042')).toBeVisible()
  await scenario(page, 'invalid-response')
  await page.evaluate(() => { const now = Date.now.bind(Date); Date.now = () => now() + 31000 })
  const otherTab = await context.newPage()
  await otherTab.goto('about:blank')
  await otherTab.bringToFront()
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); window.dispatchEvent(new Event('visibilitychange')) })
  await page.bringToFront()
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); window.dispatchEvent(new Event('visibilitychange')) })
  await expect(page.getByRole('alert')).toContainText('Não foi possível carregar os NFTs.')
  expect(errors).toEqual([])
  await scenario(page, 'normal')
  await page.getByRole('button', { name: 'Tentar novamente' }).click()
  await expect(page.getByText('Emerald Ape #042')).toBeVisible()
  await otherTab.close()
})

test('respostas HTTP de erro e latência variável passam pelo MSW', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('Emerald Ape #042')).toBeVisible()
  for (const [mode, status] of [['http400', 400], ['http500', 503]] as const) {
    await scenario(page, mode)
    expect(await page.evaluate(async () => (await fetch('/api/nfts')).status)).toBe(status)
  }
  await scenario(page, 'out-of-order')
  const order = await page.evaluate(async () => {
    const results: string[] = []
    await Promise.all(['Emerald', 'Sage'].map(async name => {
      const response = await fetch(`/api/nfts?q=${name}`)
      const data = await response.json() as { items: { name: string }[] }
      results.push(data.items[0].name)
    }))
    return results
  })
  expect(order[0]).toContain('Sage')
  expect(order[1]).toContain('Emerald')
})

test('busca mantém o resultado mais recente quando requisições chegam fora de ordem', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('Emerald Ape #042')).toBeVisible()
  await scenario(page, 'out-of-order')
  const search = page.getByRole('searchbox', { name: 'Buscar NFTs' })
  await search.fill('Emerald')
  await expect(page).toHaveURL(/q=Emerald/)
  await search.fill('Sage')
  await expect(page.getByText('Sage Nomad #009')).toBeVisible()
  await page.waitForTimeout(2500)
  await expect(page.getByText('Sage Nomad #009')).toBeVisible()
  await expect(page.getByText('Emerald Ape #042')).toHaveCount(0)
})

test('reset restaura catálogo e armazenamento do projeto sem afetar outros dados', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('Emerald Ape #042')).toBeVisible()
  await page.evaluate(async () => {
    localStorage.setItem('other-app', 'keep')
    localStorage.setItem('kurio:scenario:payment-declined', '1')
    sessionStorage.setItem('kurio:checkout-draft:test', 'draft')
    await fetch('/api/__mock/nft', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: '1', price: '8', available: 0 }) })
  })
  await expect.poll(() => page.evaluate(async () => ((await (await fetch('/api/nfts/1')).json()) as { price: string }).price)).toBe('8')
  expect(await page.evaluate(async () => (await fetch('/api/__mock/reset', { method: 'POST' })).status)).toBe(204)
  expect(await page.evaluate(() => ({ other: localStorage.getItem('other-app'), mockKeys: Object.keys(localStorage).filter(key => key.startsWith('kurio:')), draft: sessionStorage.getItem('kurio:checkout-draft:test') }))).toEqual({ other: 'keep', mockKeys: [], draft: null })
  await page.reload()
  await expect(page.getByText('Emerald Ape #042')).toBeVisible()
  await expect(page.getByText('1.19 ETH').first()).toBeVisible()
})
