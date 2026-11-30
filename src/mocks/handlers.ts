import { http, HttpResponse, delay } from 'msw'
import type { CartItem, Nft, Order, OrderInput, Quote } from '../types'
import { formatEth, parseEth } from '../money'
import { createAuthHandlers, currentUserId, expireSession } from './auth'
import { accountHandlers, walletsFor } from './account'
import { broadcast, interruptSockets, socketHandler } from './socket'
import { resetNetworkScenario, scenarioHandlers } from './scenarios'

const names = ['Emerald Ape #042', 'Sage Nomad #009', 'Neon Vessel #552', 'Cosmic Bloom #118', 'Violet Nomad #314', 'Ivory Baron #088', 'Golden Beat #207', 'Golden Echo #041', 'Golden Signal #160', 'Emerald Origin #011', 'Sage Dream #036', 'Neon Night #012']
const images = ['nft-03', 'nft-04', 'nft-05', 'nft-06', 'nft-07', 'nft-08', 'nft-09', 'nft-10', 'nft-11', 'nft-03', 'nft-04', 'nft-05']
const detailArtwork: Record<number, string> = { 0: '01', 3: '06', 4: '07', 5: '08', 6: '09', 8: '10' }
const prices = ['1.19', '1.69', '1.99', '1.29', '1.39', '1.79', '0.99', '0.89', '0.39', '2.19', '0.79', '1.49']
const fixtures: Nft[] = names.map((name, i) => ({
  id: String(i + 1), name, price: prices[i], image: `/assets/${images[i]}.png`,
  ...(detailArtwork[i] ? { gallery: [`/assets/collection-artwork-${detailArtwork[i]}.png`] } : {}),
  collection: i < 6 ? ['Arte digital', 'Fotografia', 'Colecionáveis'][i % 3] : ['Música', 'Arte 3D', 'Generativa', 'Jogos', 'Assinaturas', 'Utilidade'][i - 6],
  network: i === 8 ? 'Solana' : i % 2 === 0 ? 'Ethereum' : 'Polygon', isNew: [0, 1, 2, 3, 6, 9].includes(i), trending: [0, 2, 4, 6, 8].includes(i), available: 10, version: 1,
  editions: [
    { id: '1-1', label: '1/1', available: 1 },
    { id: '1-10', label: '1/10', available: 3 },
    { id: '1-50', label: '1/50', available: 10 },
    { id: 'open', label: 'ABERTA', available: 0 },
  ],
}))
const DEFAULT_EDITION = '1-50'
const nfts: Nft[] = fixtures.map(nft => ({ ...nft, editions: nft.editions.map(edition => ({ ...edition })) }))
function syncCatalog() {
  let changes: Record<string, Partial<Nft>> = {}
  try {
    const value: unknown = JSON.parse(localStorage.getItem('kurio:nft-overrides:v1') ?? '{}')
    if (value && typeof value === 'object') changes = value as Record<string, Partial<Nft>>
  } catch { /* invalid mock state is ignored */ }
  for (const [index, nft] of nfts.entries()) {
    Object.assign(nft, fixtures[index], { editions: fixtures[index].editions.map(edition => ({ ...edition })) })
    const entry = changes[nft.id]
    if (entry && typeof entry.price === 'string' && Number.isInteger(entry.available) && Number.isInteger(entry.version)) {
      Object.assign(nft, { price: entry.price, available: entry.available, version: entry.version })
      if (Array.isArray(entry.editions)) for (const edition of nft.editions) {
        const stored = entry.editions.find(item => item.id === edition.id)
        if (stored && Number.isInteger(stored.available) && stored.available >= 0) edition.available = stored.available
      }
      else nft.editions.find(edition => edition.id === DEFAULT_EDITION)!.available = entry.available!
      nft.available = nft.editions.find(edition => edition.id === DEFAULT_EDITION)!.available
    }
  }
}
function persistCatalog() {
  const overrides = Object.fromEntries(nfts.filter(item => item.version > 1).map(item => [item.id, { price: item.price, available: item.available, version: item.version, editions: item.editions }]))
  localStorage.setItem('kurio:nft-overrides:v1', JSON.stringify(overrides))
}
function publishNft(nft: Nft) {
  broadcast('nft.updated', { id: `nft:${nft.id}:v${nft.version}`, resourceId: nft.id, version: nft.version })
}
function adjustInventory(items: CartItem[], multiplier: 1 | -1) {
  syncCatalog()
  const changed = new Set<Nft>()
  for (const item of items) {
    const nft = nfts.find(entry => entry.id === item.nft.id)
    if (!nft) continue
    const edition = nft.editions.find(entry => entry.id === (item.editionId ?? DEFAULT_EDITION))
    if (!edition) continue
    edition.available += multiplier * item.quantity
    nft.available = nft.editions.find(entry => entry.id === DEFAULT_EDITION)!.available
    changed.add(nft)
  }
  for (const nft of changed) nft.version += 1
  persistCatalog()
  for (const nft of changed) publishNft(nft)
}

const GUEST_CART_KEY = 'kurio:guest-cart:v1'
const userCartKey = (userId: string) => `kurio:cart:v1:${userId}`
const currentCartKey = () => { const userId = currentUserId(); return userId ? userCartKey(userId) : GUEST_CART_KEY }
type StoredItem = { id: string; editionId: string; quantity: number }
function readCart(key = currentCartKey()): StoredItem[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(value) ? value.filter(item => typeof item?.id === 'string' && Number.isInteger(item.quantity) && item.quantity > 0).map(item => ({ id: item.id as string, editionId: typeof item.editionId === 'string' ? item.editionId : DEFAULT_EDITION, quantity: item.quantity as number })) : []
  } catch { return [] }
}
function mergeGuestCart(userId: string) {
  syncCatalog()
  const guest = readCart(GUEST_CART_KEY)
  if (!guest.length) return
  const key = userCartKey(userId)
  const merged = readCart(key)
  const remaining: StoredItem[] = []
  for (const item of guest) {
    const nft = nfts.find(entry => entry.id === item.id)
    if (!nft) { remaining.push(item); continue }
    const edition = nft.editions.find(entry => entry.id === item.editionId)
    if (!edition) { remaining.push(item); continue }
    const existing = merged.find(entry => entry.id === item.id && entry.editionId === item.editionId)
    const added = Math.min(item.quantity, Math.max(0, edition.available - (existing?.quantity ?? 0)))
    if (existing) existing.quantity += added
    else if (added) merged.push({ id: item.id, editionId: item.editionId, quantity: added })
    if (item.quantity > added) remaining.push({ id: item.id, editionId: item.editionId, quantity: item.quantity - added })
  }
  localStorage.setItem(key, JSON.stringify(merged))
  localStorage.setItem(GUEST_CART_KEY, JSON.stringify(remaining))
}
function cartResponse(items: StoredItem[]) {
  syncCatalog()
  const detailed: CartItem[] = items.flatMap(item => {
    const nft = nfts.find(entry => entry.id === item.id)
    return nft && nft.editions.some(edition => edition.id === item.editionId) ? [{ nft, editionId: item.editionId, quantity: item.quantity }] : []
  })
  const subtotal = detailed.reduce((sum, item) => sum + parseEth(item.nft.price) * BigInt(item.quantity), 0n)
  return { items: detailed, subtotal: formatEth(subtotal) }
}
function saveCart(items: StoredItem[], key = currentCartKey()) {
  localStorage.setItem(key, JSON.stringify(items))
  return HttpResponse.json(cartResponse(items))
}
function invalidCartSession(request: Request) {
  const expected = request.headers.get('X-Kurio-User-Id')
  return !!expected && expected !== currentUserId()
}
function calculateQuote(items: StoredItem[], coupon: string): Quote | null {
  if (coupon && coupon !== 'KURIO10') return null
  const cart = cartResponse(items)
  const subtotal = parseEth(cart.subtotal)
  const discount = coupon ? subtotal / 10n : 0n
  const networkFee = cart.items.length ? parseEth('0.016') : 0n
  return { subtotal: formatEth(subtotal), discount: formatEth(discount), networkFee: formatEth(networkFee), total: formatEth(subtotal - discount + networkFee), coupon: coupon || null }
}
type StoredOrder = { key: string; request: string; order: Order; dueAt?: number; outcome?: 'confirmed' | 'declined' }
const orderTimers = new Set<ReturnType<typeof setTimeout>>()
let generation = 0
function readOrders(userId: string): StoredOrder[] {
  try { const data: unknown = JSON.parse(localStorage.getItem(`kurio:orders:v1:${userId}`) ?? '[]'); return Array.isArray(data) ? data : [] } catch { return [] }
}
function settleOrder(userId: string, orderId: string): Order | null {
  const orders = readOrders(userId)
  const record = orders.find(item => item.order.id === orderId)
  if (!record) return null
  if (record.order.status !== 'pending' || !record.dueAt || Date.now() < record.dueAt) return record.order
  const status = record.outcome === 'declined' ? 'declined' : 'confirmed'
  const result: Order = { ...record.order, status, version: 2, transaction: status === 'confirmed' ? `SIM-${crypto.randomUUID()}` : null }
  record.order = result
  localStorage.setItem(`kurio:orders:v1:${userId}`, JSON.stringify(orders))
  if (status === 'confirmed') {
    const purchased = new Map(result.items.map(item => [`${item.nft.id}:${item.editionId ?? DEFAULT_EDITION}`, item.quantity]))
    const remaining = readCart(userCartKey(userId)).map(item => ({ ...item, quantity: item.quantity - (purchased.get(`${item.id}:${item.editionId}`) ?? 0) })).filter(item => item.quantity > 0)
    localStorage.setItem(userCartKey(userId), JSON.stringify(remaining))
  } else adjustInventory(result.items, 1)
  broadcast('order.updated', { id: `order:${result.id}:v2`, resourceId: result.id, userId, version: 2 })
  return result
}
function reconcileOrders(userId: string) {
  for (const record of readOrders(userId)) if (record.order.status === 'pending') settleOrder(userId, record.order.id)
  return readOrders(userId)
}

export const handlers = [
  socketHandler,
  http.post('/api/__mock/reset', () => {
    generation++
    resetNetworkScenario()
    for (const timer of orderTimers) clearTimeout(timer)
    orderTimers.clear()
    for (const storage of [localStorage, sessionStorage]) {
      for (const key of Object.keys(storage)) if (key.startsWith('kurio:')) storage.removeItem(key)
    }
    syncCatalog()
    interruptSockets()
    return new HttpResponse(null, { status: 204 })
  }),
  ...scenarioHandlers,
  ...createAuthHandlers(mergeGuestCart),
  ...accountHandlers,
  http.post('/api/__mock/nft', async ({ request }) => {
    let body: { id?: unknown; editionId?: unknown; price?: unknown; available?: unknown; eventVersion?: unknown; eventOnly?: unknown }
    try { body = await request.json() as typeof body } catch { return HttpResponse.json({ message: 'Dados inválidos.' }, { status: 400 }) }
    syncCatalog()
    const nft = nfts.find(item => item.id === body.id)
    if (!nft || (body.eventOnly !== true && (typeof body.price !== 'string' || !/^\d+(\.\d{1,18})?$/.test(body.price) || !Number.isInteger(body.available) || Number(body.available) < 0))) return HttpResponse.json({ message: 'Cenário inválido.' }, { status: 422 })
    if (body.eventOnly !== true) {
      const edition = nft.editions.find(item => item.id === (body.editionId ?? DEFAULT_EDITION))
      if (!edition) return HttpResponse.json({ message: 'Edição não encontrada.' }, { status: 404 })
      nft.price = body.price as string
      edition.available = body.available as number
      nft.available = nft.editions.find(item => item.id === DEFAULT_EDITION)!.available
      nft.version += 1
      persistCatalog()
    }
    const version = Number.isInteger(body.eventVersion) ? Number(body.eventVersion) : nft.version
    broadcast('nft.updated', { id: `nft:${nft.id}:v${version}`, resourceId: nft.id, version })
    return HttpResponse.json(nft)
  }),
  http.post('/api/__mock/disconnect', () => { interruptSockets(); return new HttpResponse(null, { status: 204 }) }),
  http.get('/api/nfts', async ({ request }) => {
    await delay(250)
    syncCatalog()
    const params = new URL(request.url).searchParams
    const q = (params.get('q') ?? '').trim().toLocaleLowerCase('pt-BR')
    const collection = (params.get('collection') ?? '').split(',').filter(Boolean)
    const network = (params.get('network') ?? '').split(',').filter(Boolean)
    const tab = params.get('tab') ?? ''
    const minPrice = params.get('minPrice') ?? ''
    const maxPrice = params.get('maxPrice') ?? ''
    let min: bigint | null = null
    let max: bigint | null = null
    try {
      if (minPrice) min = parseEth(minPrice)
      if (maxPrice) max = parseEth(maxPrice)
    } catch { return HttpResponse.json({ message: 'Faixa de preço inválida.' }, { status: 422 }) }
    if (min !== null && max !== null && min > max) return HttpResponse.json({ message: 'A faixa de preço é inválida.' }, { status: 422 })
    const sort = params.get('sort') ?? 'recent'
    const requestedPage = Number(params.get('page') ?? 1)
    const page = Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1
    const filtered = nfts.filter(nft => nft.name.toLocaleLowerCase('pt-BR').includes(q) &&
      (!collection.length || collection.includes(nft.collection)) && (!network.length || network.includes(nft.network)) &&
      (tab !== 'new' || nft.isNew) && (tab !== 'trending' || nft.trending) &&
      (min === null || parseEth(nft.price) >= min) && (max === null || parseEth(nft.price) <= max))
    if (sort === 'price-asc') filtered.sort((a, b) => parseEth(a.price) < parseEth(b.price) ? -1 : parseEth(a.price) > parseEth(b.price) ? 1 : 0)
    if (sort === 'price-desc') filtered.sort((a, b) => parseEth(a.price) > parseEth(b.price) ? -1 : parseEth(a.price) < parseEth(b.price) ? 1 : 0)
    const facets = { collections: {} as Record<string, number>, networks: {} as Record<string, number> }
    for (const nft of nfts) {
      facets.collections[nft.collection] = (facets.collections[nft.collection] ?? 0) + 1
      facets.networks[nft.network] = (facets.networks[nft.network] ?? 0) + 1
    }
    return HttpResponse.json({ items: filtered.slice((page - 1) * 9, page * 9), total: filtered.length, page, pages: Math.ceil(filtered.length / 9), facets })
  }),
  http.get('/api/nfts/:id', async ({ params }) => {
    await delay(250)
    syncCatalog()
    const nft = nfts.find(item => item.id === params.id)
    return nft ? HttpResponse.json(nft) : HttpResponse.json({ message: 'NFT não encontrado.' }, { status: 404 })
  }),
  http.get('/api/cart', ({ request }) => invalidCartSession(request) ? HttpResponse.json({ message: 'Sessão expirada.' }, { status: 401 }) : HttpResponse.json(cartResponse(readCart()))),
  http.post('/api/wallet-connection', async ({ request }) => {
    const userId = currentUserId()
    if (!userId) return HttpResponse.json({ message: 'Sessão expirada.' }, { status: 401 })
    let body: { userId?: unknown; slot?: unknown }
    try { body = await request.json() as typeof body } catch { return HttpResponse.json({ message: 'Dados inválidos.' }, { status: 400 }) }
    if (currentUserId() !== userId || body.userId !== userId) return HttpResponse.json({ message: 'Sessão alterada.' }, { status: 401 })
    if ((body.slot !== 'primary' && body.slot !== 'secondary') || !walletsFor(userId)[body.slot]) return HttpResponse.json({ message: 'Carteira não encontrada.' }, { status: 404 })
    if (localStorage.getItem('kurio:scenario:wallet-refused') === '1') return HttpResponse.json({ message: 'Conexão recusada pela carteira simulada.' }, { status: 403 })
    return HttpResponse.json({ connected: true })
  }),
  http.get('/api/favorites', ({ request }) => {
    const userId = currentUserId()
    if (!userId || invalidCartSession(request)) return HttpResponse.json({ message: 'Entre para acessar seus favoritos.' }, { status: 401 })
    try {
      const value: unknown = JSON.parse(localStorage.getItem(`kurio:favorites:v1:${userId}`) ?? '[]')
      return HttpResponse.json(Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [])
    } catch { return HttpResponse.json([]) }
  }),
  http.put('/api/favorites/:id', async ({ params, request }) => {
    const userId = currentUserId()
    if (!userId) return HttpResponse.json({ message: 'Entre para acessar seus favoritos.' }, { status: 401 })
    if (!nfts.some(nft => nft.id === params.id)) return HttpResponse.json({ message: 'NFT não encontrado.' }, { status: 404 })
    let body: { favorite?: unknown; userId?: unknown }
    try { body = await request.json() as { favorite?: unknown; userId?: unknown } } catch { return HttpResponse.json({ message: 'Dados inválidos.' }, { status: 400 }) }
    if (currentUserId() !== userId || body.userId !== userId) return HttpResponse.json({ message: 'Sessão alterada.' }, { status: 401 })
    if (typeof body.favorite !== 'boolean') return HttpResponse.json({ message: 'Dados inválidos.' }, { status: 422 })
    if (localStorage.getItem('kurio:scenario:favorite-fail-once') === '1') {
      localStorage.removeItem('kurio:scenario:favorite-fail-once')
      return HttpResponse.json({ message: 'Falha temporária ao salvar favorito.' }, { status: 503 })
    }
    const key = `kurio:favorites:v1:${userId}`
    let ids: string[] = []
    try { const value: unknown = JSON.parse(localStorage.getItem(key) ?? '[]'); if (Array.isArray(value)) ids = value.filter((id): id is string => typeof id === 'string') } catch { /* reset invalid mock data */ }
    ids = ids.filter(id => id !== params.id)
    if (body.favorite) ids.push(String(params.id))
    localStorage.setItem(key, JSON.stringify(ids))
    return HttpResponse.json(ids)
  }),
  http.post('/api/quote', async ({ request }) => {
    if (invalidCartSession(request)) return HttpResponse.json({ message: 'Sessão expirada.' }, { status: 401 })
    const key = currentCartKey()
    let body: { coupon?: unknown }
    try { body = await request.json() as { coupon?: unknown } } catch { return HttpResponse.json({ message: 'Dados inválidos.' }, { status: 400 }) }
    if (invalidCartSession(request) || key !== currentCartKey()) return HttpResponse.json({ message: 'Sessão alterada. Tente novamente.' }, { status: 401 })
    if (body.coupon !== undefined && typeof body.coupon !== 'string') return HttpResponse.json({ message: 'Cupom inválido.' }, { status: 422 })
    const coupon = typeof body.coupon === 'string' ? body.coupon.trim().toUpperCase() : ''
    if (coupon === 'EXPIRADO') return HttpResponse.json({ message: 'Este cupom expirou.' }, { status: 422 })
    if (coupon && coupon !== 'KURIO10') return HttpResponse.json({ message: 'Cupom inválido.' }, { status: 422 })
    return HttpResponse.json(calculateQuote(readCart(key), coupon))
  }),
  http.post('/api/orders', async ({ request }) => {
    const started = generation
    if (localStorage.getItem('kurio:scenario:expire-on-next-order') === '1') {
      localStorage.removeItem('kurio:scenario:expire-on-next-order')
      expireSession()
    }
    const userId = currentUserId()
    if (!userId) return HttpResponse.json({ message: 'Sessão expirada.' }, { status: 401 })
    const key = request.headers.get('Idempotency-Key')
    if (!key || key.length > 100) return HttpResponse.json({ message: 'Chave de idempotência ausente.' }, { status: 400 })
    let input: OrderInput
    try { input = await request.json() as OrderInput } catch { return HttpResponse.json({ message: 'Dados inválidos.' }, { status: 400 }) }
    if (currentUserId() !== userId || input?.userId !== userId) return HttpResponse.json({ message: 'Sessão alterada.' }, { status: 401 })
    const requestText = JSON.stringify(input)
    const orders = reconcileOrders(userId)
    const previous = orders.find(item => item.key === key)
    if (previous) return previous.request === requestText ? HttpResponse.json(previous.order) : HttpResponse.json({ message: 'Chave reutilizada com outro pedido.' }, { status: 409 })
    if (orders.some(item => item.order.status === 'pending')) return HttpResponse.json({ message: 'Já existe um pedido pendente. Acompanhe o pedido antes de iniciar outro.' }, { status: 409 })
    if (!input.collector || typeof input.collector.name !== 'string' || input.collector.name.trim().length < 2 || typeof input.collector.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.collector.email) || (input.walletSlot !== 'primary' && input.walletSlot !== 'secondary')) return HttpResponse.json({ message: 'Confira os dados do colecionador e a carteira.' }, { status: 422 })
    const optionalCollectorFields = ['username', 'profileName', 'secondaryAddress', 'referralCode', 'ens', 'notes'] as const
    if (optionalCollectorFields.some(field => input.collector[field] !== undefined && (typeof input.collector[field] !== 'string' || input.collector[field].length > (field === 'notes' ? 1000 : 200)))) return HttpResponse.json({ message: 'Confira os dados do colecionador.' }, { status: 422 })
    const wallet = walletsFor(userId)[input.walletSlot]
    if (!wallet) return HttpResponse.json({ message: 'Cadastre uma carteira antes de comprar.' }, { status: 422 })
    if (JSON.stringify(wallet) !== JSON.stringify(input.wallet)) return HttpResponse.json({ message: 'A carteira mudou. Revise antes de confirmar.' }, { status: 409 })
    const stored = readCart(userCartKey(userId))
    const cart = cartResponse(stored)
    const coupon = typeof input.quote?.coupon === 'string' ? input.quote.coupon : ''
    const quote = calculateQuote(stored, coupon)
    if (!quote || !cart.items.length || cart.items.some(item => item.quantity > (item.nft.editions.find(edition => edition.id === item.editionId)?.available ?? 0)) || JSON.stringify(cart.items) !== JSON.stringify(input.items) || JSON.stringify(quote) !== JSON.stringify(input.quote)) return HttpResponse.json({ message: 'O carrinho ou a cotação mudou. Revise antes de confirmar.' }, { status: 409 })
    const declined = localStorage.getItem('kurio:scenario:payment-declined') === '1'
    const order: Order = { id: crypto.randomUUID(), version: 1, status: 'pending', transaction: null, createdAt: new Date().toISOString(), items: cart.items.map(item => ({ nft: { ...item.nft, editions: item.nft.editions.map(edition => ({ ...edition })) }, editionId: item.editionId, quantity: item.quantity })), quote, wallet: { ...wallet }, collector: { name: input.collector.name.trim(), email: input.collector.email.trim(), ...Object.fromEntries(optionalCollectorFields.filter(field => input.collector[field] !== undefined).map(field => [field, input.collector[field]?.trim()])) } }
    const configuredDelay = Number(localStorage.getItem('kurio:scenario:pending-duration-ms') ?? 1500)
    const duration = Number.isFinite(configuredDelay) ? Math.max(500, Math.min(configuredDelay, 30000)) : 1500
    const dueAt = Date.now() + duration
    localStorage.setItem(`kurio:orders:v1:${userId}`, JSON.stringify([...orders, { key, request: requestText, order, dueAt, outcome: declined ? 'declined' : 'confirmed' } satisfies StoredOrder]))
    adjustInventory(order.items, -1)
    const timer = setTimeout(() => { orderTimers.delete(timer); if (started === generation) settleOrder(userId, order.id) }, duration)
    orderTimers.add(timer)
    broadcast('order.updated', { id: `order:${order.id}:v1`, resourceId: order.id, userId, version: 1 })
    if (localStorage.getItem('kurio:scenario:order-timeout-once') === '1') { localStorage.removeItem('kurio:scenario:order-timeout-once'); await delay(11000) }
    if (started !== generation) return HttpResponse.json({ message: 'Cenário reiniciado.' }, { status: 409 })
    return HttpResponse.json(order)
  }),
  http.get('/api/orders/pending', ({ request }) => {
    const userId = currentUserId()
    if (!userId || invalidCartSession(request)) return HttpResponse.json({ message: 'Sessão expirada.' }, { status: 401 })
    return HttpResponse.json(reconcileOrders(userId).find(item => item.order.status === 'pending')?.order ?? null)
  }),
  http.get('/api/orders/:id', ({ params, request }) => {
    const userId = currentUserId()
    if (!userId || invalidCartSession(request)) return HttpResponse.json({ message: 'Sessão expirada.' }, { status: 401 })
    const order = settleOrder(userId, String(params.id))
    return order ? HttpResponse.json(order) : HttpResponse.json({ message: 'Pedido não encontrado.' }, { status: 404 })
  }),
  http.put('/api/cart/:id', async ({ params, request }) => {
    if (invalidCartSession(request)) return HttpResponse.json({ message: 'Sessão expirada.' }, { status: 401 })
    const key = currentCartKey()
    let body: { quantity?: unknown; editionId?: unknown }
    try { body = await request.json() as typeof body } catch { return HttpResponse.json({ message: 'Dados inválidos.' }, { status: 400 }) }
    if (invalidCartSession(request) || key !== currentCartKey()) return HttpResponse.json({ message: 'Sessão alterada. Tente novamente.' }, { status: 401 })
    syncCatalog()
    const nft = nfts.find(item => item.id === params.id)
    if (!nft) return HttpResponse.json({ message: 'NFT não encontrado.' }, { status: 404 })
    const editionId = typeof body.editionId === 'string' ? body.editionId : DEFAULT_EDITION
    const edition = nft.editions.find(item => item.id === editionId)
    if (!edition || typeof body.quantity !== 'number' || !Number.isInteger(body.quantity) || body.quantity < 1 || body.quantity > edition.available)
      return HttpResponse.json({ message: 'Quantidade indisponível.' }, { status: 422 })
    const items = readCart(key).filter(item => item.id !== nft.id || item.editionId !== editionId)
    return saveCart([...items, { id: nft.id, editionId, quantity: body.quantity }], key)
  }),
  http.delete('/api/cart/:id', ({ params, request }) => {
    if (invalidCartSession(request)) return HttpResponse.json({ message: 'Sessão expirada.' }, { status: 401 })
    const editionId = new URL(request.url).searchParams.get('editionId') ?? DEFAULT_EDITION
    return saveCart(readCart().filter(item => item.id !== params.id || item.editionId !== editionId))
  }),
]
