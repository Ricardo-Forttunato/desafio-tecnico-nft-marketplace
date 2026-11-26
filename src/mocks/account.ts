import { http, HttpResponse } from 'msw'
import type { Profile, Wallet, Wallets } from '../types'
import { currentUser, currentUserId } from './auth'

const profileKey = (id: string) => `kurio:profile:v1:${id}`
const walletsKey = (id: string) => `kurio:wallets:v1:${id}`
function read<T>(key: string, fallback: T): T {
  try { const value: unknown = JSON.parse(localStorage.getItem(key) ?? 'null'); return value && typeof value === 'object' ? value as T : fallback } catch { return fallback }
}
export function walletsFor(userId: string): Wallets { return read<Wallets>(walletsKey(userId), { primary: null, secondary: null }) }
function denied() { return HttpResponse.json({ message: 'Sessão expirada ou alterada.' }, { status: 401 }) }
function mismatched(request: Request, userId: string) {
  const expected = request.headers.get('X-Kurio-User-Id')
  return !!expected && expected !== userId
}
async function parse(request: Request): Promise<Record<string, unknown>> {
  try { const body: unknown = await request.json(); return body && typeof body === 'object' ? body as Record<string, unknown> : {} } catch { return {} }
}
function walletValid(value: unknown): value is Wallet {
  if (!value || typeof value !== 'object') return false
  const item = value as Record<string, unknown>
  if (typeof item.label !== 'string' || item.label.trim().length < 2 || typeof item.type !== 'string' || !item.type.trim() || typeof item.address !== 'string') return false
  if (item.network === 'Ethereum' || item.network === 'Polygon') return /^0x[0-9a-fA-F]{40}$/.test(item.address)
  if (item.network === 'Solana') return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(item.address)
  return false
}
export const accountHandlers = [
  http.get('/api/profile', ({ request }) => {
    const user = currentUser()
    if (!user || mismatched(request, user.id)) return denied()
    return HttpResponse.json(read<Profile>(profileKey(user.id), { name: user.name, username: '', email: user.email, ens: '', walletNickname: '', avatar: null }))
  }),
  http.put('/api/profile', async ({ request }) => {
    const id = currentUserId()
    if (!id) return denied()
    const body = await parse(request)
    if (id !== currentUserId() || body.userId !== id) return denied()
    const profile = body.profile as Partial<Profile> | undefined
    if (!profile || typeof profile.name !== 'string' || profile.name.trim().length < 2 || typeof profile.username !== 'string' || profile.username.trim().length < 2 || typeof profile.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.email) || typeof profile.ens !== 'string' || typeof profile.walletNickname !== 'string' || !(profile.avatar === null || (typeof profile.avatar === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(profile.avatar) && profile.avatar.length <= 350000))) return HttpResponse.json({ message: 'Confira os dados do perfil e o avatar (PNG, JPEG ou WebP de até 250 KB).' }, { status: 422 })
    const saved: Profile = { name: profile.name.trim(), username: profile.username.trim(), email: profile.email.trim(), ens: profile.ens.trim(), walletNickname: profile.walletNickname.trim(), avatar: profile.avatar }
    localStorage.setItem(profileKey(id), JSON.stringify(saved))
    return HttpResponse.json(saved)
  }),
  http.get('/api/wallets', ({ request }) => {
    const id = currentUserId()
    return id && !mismatched(request, id) ? HttpResponse.json(walletsFor(id)) : denied()
  }),
  http.put('/api/wallets/:slot', async ({ params, request }) => {
    const id = currentUserId()
    if (!id) return denied()
    const body = await parse(request)
    if (id !== currentUserId() || body.userId !== id) return denied()
    if ((params.slot !== 'primary' && params.slot !== 'secondary') || !walletValid(body.wallet)) return HttpResponse.json({ message: 'Confira apelido, tipo, rede e endereço da carteira.' }, { status: 422 })
    const wallets = read<Wallets>(walletsKey(id), { primary: null, secondary: null })
    wallets[params.slot] = body.wallet
    localStorage.setItem(walletsKey(id), JSON.stringify(wallets))
    return HttpResponse.json(wallets)
  }),
]
