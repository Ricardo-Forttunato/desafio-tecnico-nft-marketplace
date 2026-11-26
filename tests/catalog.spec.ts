import { test, expect } from '@playwright/test'

test('busca e filtros combinados persistem na URL', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('Emerald Ape #042')).toBeVisible()
  await page.getByLabel('Coleções').selectOption('Arte digital')
  await page.getByLabel('Rede', { exact: true }).selectOption('Ethereum')
  await page.getByRole('searchbox', { name: 'Buscar NFTs' }).fill('Emerald')
  await expect(page.getByText('Emerald Ape #042')).toBeVisible()
  await expect(page.getByText('Sage Nomad #009')).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('searchbox', { name: 'Buscar NFTs' })).toHaveValue('Emerald')
  await expect(page.getByLabel('Coleções')).toHaveValue('Arte digital')
})

test('detalhe direto e NFT inexistente', async ({ page }) => {
  await page.goto('/nft/1')
  await expect(page.getByRole('heading', { name: 'Emerald Ape #042' })).toBeVisible()
  await page.goto('/nft/999')
  await expect(page.getByRole('heading', { name: 'NFT não encontrado' })).toBeVisible()
})

test('carrinho permite adicionar, alterar, persistir e remover', async ({ page }) => {
  await page.goto('/nft/1')
  await page.getByRole('button', { name: 'Adicionar ao carrinho' }).click()
  await expect(page.getByRole('status')).toContainText('adicionado')
  await page.getByRole('link', { name: 'Ver carrinho' }).click()
  await expect(page.getByText('1.19 ETH', { exact: true })).toHaveCount(2)
  await page.getByRole('button', { name: 'Aumentar quantidade de Emerald Ape #042' }).click()
  await expect(page.getByText('2.38 ETH', { exact: true })).toHaveCount(2)
  await page.reload()
  await expect(page.getByLabel('Quantidade de Emerald Ape #042', { exact: true })).toHaveText('2')
  await page.getByRole('button', { name: 'Remover' }).click()
  await expect(page.getByText('Seu carrinho está vazio.')).toBeVisible()
})
