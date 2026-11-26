import axios from 'axios'
import type { Cart, CatalogResponse, Nft, Quote, User } from './types'

const api = axios.create({ baseURL: '/api', timeout: 10000 })
export interface CatalogSearch { q: string; collection: string; network: string; sort: string; page: number }
export async function getCatalog(search: CatalogSearch, signal: AbortSignal): Promise<CatalogResponse> {
  const { data } = await api.get<CatalogResponse>('/nfts', { params: search, signal })
  return data
}
export async function getNft(id: string, signal: AbortSignal): Promise<Nft> {
  const { data } = await api.get<Nft>(`/nfts/${encodeURIComponent(id)}`, { signal })
  return data
}
export async function getCart(signal: AbortSignal): Promise<Cart> {
  return (await api.get<Cart>('/cart', { signal })).data
}
export async function setCartItem(id: string, quantity: number): Promise<Cart> {
  return (await api.put<Cart>(`/cart/${encodeURIComponent(id)}`, { quantity })).data
}
export async function removeCartItem(id: string): Promise<Cart> {
  return (await api.delete<Cart>(`/cart/${encodeURIComponent(id)}`)).data
}
export async function getQuote(coupon: string, signal: AbortSignal): Promise<Quote> {
  return (await api.post<Quote>('/quote', { coupon }, { signal })).data
}
export async function getSession(signal: AbortSignal): Promise<User | null> {
  try { return (await api.get<User>('/session', { signal })).data }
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
