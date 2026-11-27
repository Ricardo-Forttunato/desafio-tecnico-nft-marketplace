import { test, expect } from '@playwright/test'

test('socket atualiza NFT no carrinho e ignora evento antigo', async ({ page }) => {
  await page.goto('/nft/1')
  await expect(page.getByText('Atualizações em tempo real conectadas')).toBeAttached()
  await page.getByRole('button', { name: 'Adicionar ao carrinho' }).click()
  await expect(page.getByRole('status')).toContainText('adicionado')
  await page.getByRole('link', { name: 'Ver carrinho' }).click()
  await page.evaluate(async () => {
    const response = await fetch('/api/__mock/nft', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: '1', price: '2.5', available: 8 }) })
    if (!response.ok) throw new Error('Falha ao atualizar cenário')
  })
  await expect(page.getByText('Preço ou disponibilidade de um NFT foi atualizado. Confira o carrinho.')).toBeVisible()
  await expect(page.getByText('2.5 ETH', { exact: true })).toHaveCount(2)
  await expect(page.getByText('2.516 ETH', { exact: true })).toBeVisible()
  let updates = 0
  page.on('request', request => { if (request.url().endsWith('/api/cart')) updates++ })
  await page.evaluate(async () => {
    await fetch('/api/__mock/nft', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: '1', eventOnly: true, eventVersion: 1 }) })
  })
  await page.waitForTimeout(500)
  expect(updates).toBe(0)
  await expect(page.getByText('2.516 ETH', { exact: true })).toBeVisible()
})

test('reconexão consulta REST após alteração durante interrupção', async ({ page }) => {
  await page.goto('/nft/1')
  await expect(page.getByText('Atualizações em tempo real conectadas')).toBeAttached()
  await page.evaluate(async () => {
    await fetch('/api/__mock/disconnect', { method: 'POST' })
    await fetch('/api/__mock/nft', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: '1', price: '3.25', available: 5 }) })
  })
  await expect(page.getByText('Conexão restabelecida. Dados atualizados.')).toBeVisible({ timeout: 10000 })
  await expect(page.getByText('3.25 ETH', { exact: true }).filter({ visible: true })).toBeVisible()
})

test('sincronização se recupera após falha transitória da API', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('Emerald Ape #042')).toBeVisible()
  await expect(page.getByText('Atualizações em tempo real conectadas')).toBeAttached()
  await page.evaluate(async () => {
    await fetch('/api/__mock/scenario', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'http500', path: '/api/nfts' }) })
    await fetch('/api/__mock/nft', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: '1', price: '2.5', available: 8 }) })
  })
  await expect(page.getByText('Não foi possível sincronizar os dados. Tentando novamente.')).toBeVisible()
  await page.evaluate(async () => {
    await fetch('/api/__mock/scenario', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'normal', path: '/api/nfts' }) })
  })
  await expect(page.getByText('Atualizações em tempo real conectadas')).toBeAttached({ timeout: 10000 })
  await expect(page.getByText('2.5 ETH', { exact: true })).toBeVisible()
})
