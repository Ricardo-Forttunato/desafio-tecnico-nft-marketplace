import { http, HttpResponse } from 'msw'
import type { User } from '../types'

interface StoredUser extends User { passwordHash: string; salt: string }
interface Session { userId: string; expiresAt: number }
const USERS_KEY = 'kurio:users:v1'
const SESSION_KEY = 'kurio:session:v1'
const SESSION_DURATION = 24 * 60 * 60 * 1000
export function expireSession() { localStorage.removeItem(SESSION_KEY) }

async function hashPassword(password: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 100000 }, key, 256)
  return Array.from(new Uint8Array(bits), byte => byte.toString(16).padStart(2, '0')).join('')
}
function readUsers(): StoredUser[] {
  try { const value: unknown = JSON.parse(localStorage.getItem(USERS_KEY) ?? '[]'); return Array.isArray(value) ? value : [] } catch { return [] }
}
export function currentUserId(): string | null {
  try {
    const session = JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null') as Session | null
    if (!session || typeof session.userId !== 'string' || typeof session.expiresAt !== 'number' || session.expiresAt <= Date.now()) return null
    return readUsers().some(user => user.id === session.userId) ? session.userId : null
  } catch { return null }
}
async function users(): Promise<StoredUser[]> {
  const current = readUsers()
  if (localStorage.getItem(USERS_KEY)) return current
  const initial = await Promise.all([
    { id: 'demo-1', name: 'Ana Colecionadora', email: 'ana@kurio.test', salt: 'demo-ana' },
    { id: 'demo-2', name: 'Bruno Colecionador', email: 'bruno@kurio.test', salt: 'demo-bruno' },
  ].map(async user => ({ ...user, passwordHash: await hashPassword('Kurio123!', user.salt) })))
  localStorage.setItem(USERS_KEY, JSON.stringify(initial))
  return initial
}
function publicUser(user: StoredUser): User { return { id: user.id, name: user.name, email: user.email } }
export function currentUser(): User | null {
  const id = currentUserId()
  const user = readUsers().find(item => item.id === id)
  return user ? publicUser(user) : null
}
function createSession(user: StoredUser, mergeGuestCart: (userId: string) => void) {
  mergeGuestCart(user.id)
  localStorage.setItem(SESSION_KEY, JSON.stringify({ userId: user.id, expiresAt: Date.now() + SESSION_DURATION } satisfies Session))
  return HttpResponse.json(publicUser(user))
}
async function requestBody(request: Request): Promise<Record<string, unknown>> {
  try { const body: unknown = await request.json(); return body && typeof body === 'object' ? body as Record<string, unknown> : {} } catch { return {} }
}
export const createAuthHandlers = (mergeGuestCart: (userId: string) => void) => [
  http.post('/api/__mock/expire-session', () => {
    expireSession()
    return new HttpResponse(null, { status: 204 })
  }),
  http.get('/api/session', async ({ request }) => {
    let session: Session | null = null
    const storedSession = localStorage.getItem(SESSION_KEY)
    try { session = JSON.parse(storedSession ?? 'null') as Session | null } catch { /* invalid session */ }
    const expectedUser = request.headers.get('X-Kurio-User-Id')
    if (storedSession === null && !expectedUser) return HttpResponse.json(null)
    if (!session || typeof session.expiresAt !== 'number' || session.expiresAt <= Date.now()) {
      localStorage.removeItem(SESSION_KEY)
      return HttpResponse.json({ message: 'Sessão expirada ou inexistente.' }, { status: 401 })
    }
    if (expectedUser && expectedUser !== session.userId) return HttpResponse.json({ message: 'Sessão alterada.' }, { status: 401 })
    const user = (await users()).find(item => item.id === session?.userId)
    return user ? HttpResponse.json(publicUser(user)) : HttpResponse.json({ message: 'Sessão inválida.' }, { status: 401 })
  }),
  http.post('/api/session', async ({ request }) => {
    const body = await requestBody(request)
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    const password = typeof body.password === 'string' ? body.password : ''
    const user = (await users()).find(item => item.email === email)
    if (!user || await hashPassword(password, user.salt) !== user.passwordHash) return HttpResponse.json({ message: 'E-mail ou senha inválidos.' }, { status: 401 })
    return createSession(user, mergeGuestCart)
  }),
  http.post('/api/users', async ({ request }) => {
    const body = await requestBody(request)
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    const password = typeof body.password === 'string' ? body.password : ''
    if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8) return HttpResponse.json({ message: 'Confira nome, e-mail e senha (mínimo de 8 caracteres).' }, { status: 422 })
    const current = await users()
    if (current.some(user => user.email === email)) return HttpResponse.json({ message: 'Este e-mail já está cadastrado.' }, { status: 409 })
    const salt = crypto.randomUUID()
    const user: StoredUser = { id: crypto.randomUUID(), name, email, salt, passwordHash: await hashPassword(password, salt) }
    localStorage.setItem(USERS_KEY, JSON.stringify([...current, user]))
    return createSession(user, mergeGuestCart)
  }),
  http.delete('/api/session', () => { localStorage.removeItem(SESSION_KEY); return new HttpResponse(null, { status: 204 }) }),
  http.put('/api/password', async ({ request }) => {
    const id = currentUserId()
    if (!id) return HttpResponse.json({ message: 'Sessão expirada.' }, { status: 401 })
    const body = await requestBody(request)
    if (id !== currentUserId() || body.userId !== id) return HttpResponse.json({ message: 'Sessão alterada.' }, { status: 401 })
    const current = typeof body.currentPassword === 'string' ? body.currentPassword : ''
    const next = typeof body.newPassword === 'string' ? body.newPassword : ''
    if (next.length < 8) return HttpResponse.json({ message: 'A nova senha precisa ter ao menos 8 caracteres.' }, { status: 422 })
    const all = readUsers()
    const user = all.find(item => item.id === id)
    if (!user || await hashPassword(current, user.salt) !== user.passwordHash) return HttpResponse.json({ message: 'Senha atual incorreta.' }, { status: 422 })
    const salt = crypto.randomUUID()
    const passwordHash = await hashPassword(next, salt)
    if (id !== currentUserId()) return HttpResponse.json({ message: 'Sessão alterada.' }, { status: 401 })
    localStorage.setItem(USERS_KEY, JSON.stringify(readUsers().map(item => item.id === id ? { ...item, salt, passwordHash } : item)))
    return new HttpResponse(null, { status: 204 })
  }),
]
