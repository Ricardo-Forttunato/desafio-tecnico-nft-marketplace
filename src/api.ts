import axios from 'axios'
import type { Cart, CatalogResponse, Nft, Order, OrderInput, Profile, Quote, User, Wallet, Wallets } from './types'

const api = axios.create({ baseURL: '/api', timeout: 10000 })
let getActiveUser: () => string | null = () => null
let onSessionExpired: (url: string, method: string) => void = () => {}
const requestUsers = new WeakMap<object, string | null>()

export function configureSessionRecovery(getUser: () => string | null, onExpired: (url: string, method: string) => void) {
  getActiveUser = getUser
  onSessionExpired = onExpired
}
api.interceptors.request.use(config => {
  const userId = getActiveUser()
  requestUsers.set(config, userId)
  if (userId) config.headers.set('X-Kurio-User-Id', userId)
  return config
})
api.interceptors.response.use(response => response, error => {
  if (axios.isAxiosError(error) && error.response?.status === 401 && error.config) {
    const config = error.config
    const userId = requestUsers.get(config)
    const method = config.method?.toLowerCase() ?? 'get'
    const url = config.url ?? ''
    const isLogin = (url === '/session' && method !== 'get') || url === '/users'
    if (userId && userId === getActiveUser() && !isLogin) onSessionExpired(url, method)
  }
  return Promise.reject(error)
})
export interface CatalogSearch { q: string; collection: string; network: string; sort: string; page: number; minPrice?: string; maxPrice?: string; tab?: 'new' | 'trending' | '' }
export async function getCatalog(search: CatalogSearch, signal: AbortSignal): Promise<CatalogResponse> {
  const { data } = await api.get<unknown>('/nfts', { params: search, signal })
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Resposta inválida do catálogo.')
  const value = data as Partial<CatalogResponse>
  const validCounts = (counts: unknown) => !!counts && typeof counts === 'object' && !Array.isArray(counts) && Object.values(counts).every(count => Number.isSafeInteger(count) && count >= 0)
  if (!Array.isArray(value.items) || !Number.isSafeInteger(value.total) || Number(value.total) < 0 || !Number.isSafeInteger(value.page) || Number(value.page) < 1 || !Number.isSafeInteger(value.pages) || Number(value.pages) < 0 || !value.facets || !validCounts(value.facets.collections) || !validCounts(value.facets.networks)) throw new Error('Resposta inválida do catálogo.')
  if (value.items.some(item => !item || typeof item.id !== 'string' || typeof item.name !== 'string' || typeof item.image !== 'string' || typeof item.price !== 'string' || !/^\d+(\.\d{1,18})?$/.test(item.price) || typeof item.collection !== 'string' || typeof item.network !== 'string' || !Array.isArray(item.editions))) throw new Error('Resposta inválida do catálogo.')
  return value as CatalogResponse
}
export async function getNft(id: string, signal: AbortSignal): Promise<Nft> {
  const { data } = await api.get<Nft>(`/nfts/${encodeURIComponent(id)}`, { signal })
  return data
}
export async function getCart(signal: AbortSignal): Promise<Cart> {
  return (await api.get<Cart>('/cart', { signal })).data
}
export async function setCartItem(id: string, quantity: number, editionId = '1-50'): Promise<Cart> {
  return (await api.put<Cart>(`/cart/${encodeURIComponent(id)}`, { quantity, editionId })).data
}
export async function removeCartItem(id: string, editionId = '1-50'): Promise<Cart> {
  return (await api.delete<Cart>(`/cart/${encodeURIComponent(id)}`, { params: { editionId } })).data
}
export async function getQuote(coupon: string, signal: AbortSignal): Promise<Quote> {
  return (await api.post<Quote>('/quote', { coupon }, { signal })).data
}
export async function getSession(signal: AbortSignal): Promise<User | null> {
  try { return (await api.get<User | null>('/session', { signal })).data }
  catch (error) { if (axios.isAxiosError(error) && error.response?.status === 401) return null; throw error }
}
export async function login(email: string, password: string): Promise<User> {
  return (await api.post<User>('/session', { email, password })).data
}
export async function register(name: string, email: string, password: string): Promise<User> {
  return (await api.post<User>('/users', { name, email, password })).data
}
export async function logout(): Promise<void> { await api.delete('/session') }
export async function getFavorites(signal: AbortSignal): Promise<string[]> {
  return (await api.get<string[]>('/favorites', { signal })).data
}
export async function setFavorite(id: string, favorite: boolean, userId: string): Promise<string[]> {
  return (await api.put<string[]>(`/favorites/${encodeURIComponent(id)}`, { favorite, userId })).data
}
export async function getProfile(signal: AbortSignal): Promise<Profile> { return (await api.get<Profile>('/profile', { signal })).data }
export async function updateProfile(userId: string, profile: Profile): Promise<Profile> { return (await api.put<Profile>('/profile', { userId, profile })).data }
export async function changePassword(userId: string, currentPassword: string, newPassword: string): Promise<void> { await api.put('/password', { userId, currentPassword, newPassword }) }
export async function getWallets(signal: AbortSignal): Promise<Wallets> { return (await api.get<Wallets>('/wallets', { signal })).data }
export async function updateWallet(userId: string, slot: 'primary' | 'secondary', wallet: Wallet): Promise<Wallets> { return (await api.put<Wallets>(`/wallets/${slot}`, { userId, wallet })).data }
export async function createOrder(key: string, input: OrderInput): Promise<Order> { return (await api.post<Order>('/orders', input, { headers: { 'Idempotency-Key': key } })).data }
export async function getOrder(id: string, signal: AbortSignal): Promise<Order> { return (await api.get<Order>(`/orders/${encodeURIComponent(id)}`, { signal })).data }
export async function getPendingOrder(signal: AbortSignal): Promise<Order | null> { return (await api.get<Order | null>('/orders/pending', { signal })).data }
export async function connectWallet(userId: string, slot: 'primary' | 'secondary'): Promise<void> { await api.post('/wallet-connection', { userId, slot }) }
