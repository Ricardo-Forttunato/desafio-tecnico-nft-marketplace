import { test, expect } from '@playwright/test'

async function signIn(page: import('@playwright/test').Page, email: string) {
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha', { exact: true }).fill('Kurio123!')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page).not.toHaveURL(/\/entrar/)
  if (page.viewportSize()!.width <= 800 && new URL(page.url()).pathname === '/') await expect(page.getByRole('navigation', { name: 'Navegação mobile' }).getByRole('link', { name: 'Meu perfil' })).toBeVisible()
  else await expect(page.getByRole('button', { name: 'Sair' })).toBeVisible()
}

test('favoritar retoma após login e permanece isolado por usuário', async ({ page }) => {
  await page.goto('/nft/1')
  await page.getByRole('button', { name: 'Adicionar aos favoritos' }).click()
  await expect(page).toHaveURL(/\/entrar/)
  await signIn(page, 'ana@kurio.test')
  await expect(page).toHaveURL(/\/nft\/1/)
  await expect(page.getByRole('button', { name: 'Remover dos favoritos' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Remover dos favoritos' })).toBeVisible()
  await page.getByRole('button', { name: 'Sair' }).click()
  await expect(page.getByRole('link', { name: 'Entrar' })).toBeVisible()
  await page.getByRole('link', { name: 'Entrar' }).click()
  await signIn(page, 'bruno@kurio.test')
  await page.goto('/nft/1')
  await expect(page.getByRole('button', { name: 'Adicionar aos favoritos' })).toBeVisible()
})

test('falha na mutation desfaz favorito e permite nova tentativa', async ({ page }) => {
  await page.goto('/entrar')
  await signIn(page, 'ana@kurio.test')
  await page.goto('/nft/1')
  await page.evaluate(() => localStorage.setItem('kurio:scenario:favorite-fail-once', '1'))
  await page.getByRole('button', { name: 'Adicionar aos favoritos' }).click()
  await expect(page.getByRole('alert')).toContainText('Não foi possível atualizar')
  await expect(page.getByRole('button', { name: 'Adicionar aos favoritos' })).toHaveAttribute('aria-pressed', 'false')
  await page.getByRole('button', { name: 'Adicionar aos favoritos' }).click()
  await expect(page.getByRole('button', { name: 'Remover dos favoritos' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Remover dos favoritos' })).toBeVisible()
  await page.getByRole('button', { name: 'Remover dos favoritos' }).click()
  await expect(page.getByRole('button', { name: 'Adicionar aos favoritos' })).toBeVisible()
})
