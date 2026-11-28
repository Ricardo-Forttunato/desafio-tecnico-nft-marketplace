import { test, expect } from '@playwright/test'

async function expectSignedIn(page: import('@playwright/test').Page) {
  await expect(page).not.toHaveURL(/\/entrar|\/cadastro/)
  if (page.viewportSize()!.width <= 800 && new URL(page.url()).pathname === '/') await expect(page.getByRole('navigation', { name: 'Navegação mobile' }).getByRole('link', { name: 'Meu perfil' })).toBeVisible()
  else await expect(page.getByRole('button', { name: 'Sair' })).toBeVisible()
}
async function signOut(page: import('@playwright/test').Page) {
  if (page.viewportSize()!.width <= 800 && new URL(page.url()).pathname === '/') {
    await page.getByRole('navigation', { name: 'Navegação mobile' }).getByRole('link', { name: 'Meu perfil' }).click()
    await page.getByRole('button', { name: 'Encerrar sessão' }).click()
  } else await page.getByRole('button', { name: 'Sair' }).click()
}

test('consulta de visitante não gera erro e sessão expirada continua protegida', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Emerald Ape #042' })).toBeVisible()
  const guest = await page.evaluate(async () => { const response = await fetch('/api/session'); return { status: response.status, data: await response.json() } })
  expect(guest).toEqual({ status: 200, data: null })
  await page.goto('/entrar')
  await page.getByLabel('E-mail', { exact: true }).fill('ana@kurio.test')
  await page.getByLabel('Senha', { exact: true }).fill('Kurio123!')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expectSignedIn(page)
  const expired = await page.evaluate(async () => {
    await fetch('/api/__mock/expire-session', { method: 'POST' })
    return (await fetch('/api/session', { headers: { 'X-Kurio-User-Id': 'demo-1' } })).status
  })
  expect(expired).toBe(401)
})

test('login e cadastro usam modal no desktop e tela no mobile', async ({ page }) => {
  await page.goto('/')
  if (page.viewportSize()!.width > 800) {
    const icon = page.getByRole('link', { name: 'Entrar', exact: true }).locator('img[src="/assets/icons/login-desktop.svg"]')
    await expect(icon).toBeVisible()
    await expect(icon).toHaveJSProperty('naturalWidth', 19)
  }
  await page.getByRole('link', { name: 'Entrar', exact: true }).click()
  const mobile = page.viewportSize()!.width <= 800
  if (mobile) {
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByRole('heading', { name: 'Entrar', exact: true })).toBeVisible()
  } else {
    await expect(page.getByRole('dialog', { name: 'Entrar' })).toBeVisible()
    await page.getByRole('link', { name: 'Criar conta' }).click()
    await expect(page.getByRole('dialog', { name: 'Criar conta' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByRole('heading', { name: 'Emerald Ape #042' })).toBeVisible()
  }
})

test('controles de senha preservam o valor ao alternar a visibilidade', async ({ page }) => {
  await page.goto('/cadastro')
  const password = page.getByLabel('Senha', { exact: true })
  await password.fill('senha123')
  await page.getByRole('button', { name: 'Mostrar senha', exact: true }).click()
  await expect(password).toHaveAttribute('type', 'text')
  await expect(password).toHaveValue('senha123')
  await page.getByRole('button', { name: 'Ocultar senha', exact: true }).click()
  await expect(password).toHaveAttribute('type', 'password')
  await expect(page.getByRole('button', { name: 'Continuar com Google' })).toBeDisabled()
})

test('cadastro, sessão após refresh, logout e conflito', async ({ page }) => {
  await page.goto('/cadastro')
  await page.getByLabel('Nome de usuário').fill('Maria Teste')
  await page.getByLabel('E-mail').fill('maria@example.test')
  await page.getByLabel('Senha', { exact: true }).fill('senha123')
  await page.getByLabel('Confirmar senha').fill('senha123')
  await page.getByRole('button', { name: 'Criar conta' }).click()
  await expectSignedIn(page)
  if (page.viewportSize()!.width <= 800) await expect(page.getByRole('navigation', { name: 'Navegação mobile' }).getByRole('button', { name: 'Sair' })).toHaveCount(0)
  await page.reload()
  await expectSignedIn(page)
  await signOut(page)
  await expect(page.getByRole('link', { name: 'Entrar' })).toBeVisible()
  await page.goto('/cadastro')
  await page.getByLabel('Nome de usuário').fill('Maria Teste')
  await page.getByLabel('E-mail').fill('maria@example.test')
  await page.getByLabel('Senha', { exact: true }).fill('senha123')
  await page.getByLabel('Confirmar senha').fill('senha123')
  await page.getByRole('button', { name: 'Criar conta' }).click()
  await expect(page.getByRole('alert')).toHaveText('Este e-mail já está cadastrado.')
})

test('login trata credenciais inválidas e preserva carrinho de visitante', async ({ page }) => {
  await page.goto('/nft/1')
  await page.getByRole('button', { name: 'Adicionar ao carrinho' }).click()
  await expect(page.getByRole('status')).toContainText('adicionado')
  await page.goto('/entrar')
  await page.getByLabel('E-mail').fill('ana@kurio.test')
  await page.getByLabel('Senha', { exact: true }).fill('senha-errada')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('E-mail ou senha inválidos.')
  await page.getByLabel('Senha', { exact: true }).fill('Kurio123!')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expectSignedIn(page)
  await page.getByRole('link', { name: 'Carrinho: 1 itens' }).click()
  await expect(page.getByText('Emerald Ape #042')).toBeVisible()
})

test('carrinhos de usuários são isolados e itens do visitante são mesclados', async ({ page }) => {
  async function signIn(email: string) {
    await page.goto('/entrar')
    await page.getByLabel('E-mail').fill(email)
    await page.getByLabel('Senha', { exact: true }).fill('Kurio123!')
    await page.getByRole('button', { name: 'Entrar', exact: true }).click()
    await expectSignedIn(page)
  }
  await page.goto('/nft/1')
  await page.getByRole('button', { name: 'Adicionar ao carrinho' }).click()
  await expect(page.getByRole('status')).toContainText('adicionado')
  await signIn('ana@kurio.test')
  await expect(page.getByRole('link', { name: 'Carrinho: 1 itens' })).toBeVisible()
  await signOut(page)
  await expect(page.getByRole('link', { name: 'Carrinho: 0 itens' })).toBeVisible()
  await signIn('bruno@kurio.test')
  await expect(page.getByRole('link', { name: 'Carrinho: 0 itens' })).toBeVisible()
  await page.goto('/nft/2')
  await page.getByRole('button', { name: 'Adicionar ao carrinho' }).click()
  await expect(page.getByRole('status')).toContainText('adicionado')
  await signOut(page)
  await expect(page.getByRole('link', { name: 'Entrar' })).toBeVisible()
  await signIn('ana@kurio.test')
  await page.goto('/carrinho')
  await expect(page.getByText('Emerald Ape #042')).toBeVisible()
  await expect(page.getByText('Sage Nomad #009')).toHaveCount(0)
  await page.reload()
  await expect(page.getByText('Emerald Ape #042')).toBeVisible()
})

test('expiração durante a navegação retoma o favorito após login', async ({ page }) => {
  await page.goto('/entrar')
  await page.getByLabel('E-mail').fill('ana@kurio.test')
  await page.getByLabel('Senha', { exact: true }).fill('Kurio123!')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expectSignedIn(page)
  await page.goto('/nft/1')
  await expect(page.getByRole('button', { name: 'Adicionar aos favoritos' })).toBeEnabled()
  await page.evaluate(async () => { await fetch('/api/__mock/expire-session', { method: 'POST' }) })
  await page.getByRole('button', { name: 'Adicionar aos favoritos' }).click()
  await expect(page).toHaveURL(/\/entrar/)
  await expect(page.getByText('Sua sessão expirou. Entre novamente para continuar.')).toBeVisible()
  await page.getByLabel('E-mail').fill('ana@kurio.test')
  await page.getByLabel('Senha', { exact: true }).fill('Kurio123!')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page).toHaveURL(/\/nft\/1/)
  await expect(page.getByRole('button', { name: 'Remover dos favoritos' })).toBeVisible()
})
