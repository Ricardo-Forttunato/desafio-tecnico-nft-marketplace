import React from 'react'
import ReactDOM from 'react-dom/client'
import axios from 'axios'
import { QueryClient, QueryClientProvider, useMutation, useQuery } from '@tanstack/react-query'
import { createRootRoute, createRoute, createRouter, Link, Outlet, RouterProvider } from '@tanstack/react-router'
import { Search, ShoppingBag, UserRound, SlidersHorizontal } from 'lucide-react'
import { getCart, getCatalog, getNft, getQuote, removeCartItem, setCartItem, type CatalogSearch } from './api'
import { formatEth, parseEth } from './money'
import type { Nft } from './types'
import './styles.css'

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: true } } })
const rootRoute = createRootRoute({ component: Layout, notFoundComponent: () => <main className="shell"><h1>Página não encontrada</h1><Link to="/" search={{ q: '', collection: '', network: '', sort: 'recent', page: 1 }}>Voltar ao início</Link></main> })
const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  validateSearch: (raw: Record<string, unknown>): CatalogSearch => ({
    q: typeof raw.q === 'string' ? raw.q : '',
    collection: typeof raw.collection === 'string' ? raw.collection : '',
    network: typeof raw.network === 'string' ? raw.network : '',
    sort: typeof raw.sort === 'string' ? raw.sort : 'recent',
    page: Number.isInteger(Number(raw.page)) && Number(raw.page) > 0 ? Number(raw.page) : 1,
  }),
  component: Home,
})
const detailRoute = createRoute({ getParentRoute: () => rootRoute, path: '/nft/$nftId', component: Detail })
const cartRoute = createRoute({ getParentRoute: () => rootRoute, path: '/carrinho', component: CartPage })
const router = createRouter({ routeTree: rootRoute.addChildren([indexRoute, detailRoute, cartRoute]), defaultPreload: 'intent' })
declare module '@tanstack/react-router' { interface Register { router: typeof router } }

function Layout() {
  const cart = useQuery({ queryKey: ['cart'], queryFn: ({ signal }) => getCart(signal) })
  const count = cart.data?.items.reduce((total, item) => total + item.quantity, 0) ?? 0
  return <><header className="site-header shell"><Link to="/" search={{ q: '', collection: '', network: '', sort: 'recent', page: 1 }} className="logo">KURIO</Link><nav aria-label="Navegação principal"><Link to="/" search={{ q: '', collection: '', network: '', sort: 'recent', page: 1 }}>Início</Link><a href="/#catalogo">Mercado</a></nav><div className="header-actions"><a href="/#busca" aria-label="Buscar NFTs"><Search size={20} /></a><Link to="/carrinho" aria-label={`Carrinho: ${count} itens`}><ShoppingBag size={20} /> <span aria-hidden="true">{count}</span></Link><span aria-label="Conta em desenvolvimento"><UserRound size={20} /></span></div></header><Outlet /><footer className="shell footer"><strong>KURIO</strong><p>Arte digital, colecionadores e cultura.</p><small>© Kurio. Projeto de demonstração.</small></footer></>
}

function NftCard({ nft }: { nft: Nft }) {
  return <article className="card"><Link to="/nft/$nftId" params={{ nftId: nft.id }}><div className="card-image"><img src={nft.image} alt={`Arte digital ${nft.name}`} loading="lazy" /></div><h3>{nft.name}</h3><strong>{nft.price} ETH</strong></Link></article>
}

function Home() {
  const search = indexRoute.useSearch()
  const navigate = indexRoute.useNavigate()
  const query = useQuery({ queryKey: ['nfts', search], queryFn: ({ signal }) => getCatalog(search, signal) })
  const update = (values: Partial<CatalogSearch>) => navigate({ search: old => ({ ...old, ...values, page: values.page ?? 1 }) })
  return <main className="shell">
    <section className="hero"><div><p className="eyebrow">Bem-vindo à Kurio</p><h1>SEJA DONO DO FUTURO<br />DA ARTE DIGITAL</h1><p>Descubra NFTs selecionados de criadores emergentes e consagrados. Colecione arte digital rara, apoie artistas e tenha uma parte da cultura da internet.</p><a className="button" href="#catalogo">EXPLORAR</a></div><img src="/assets/hero.png" alt="Macaco digital com óculos e jaqueta verde" /></section>
    <section className="catalog" id="catalogo" aria-label="Catálogo de NFTs">
      <aside className="filters"><h2>Filtros</h2><label htmlFor="collection">Coleções</label><select id="collection" value={search.collection} onChange={e => update({ collection: e.target.value })}><option value="">Todas as coleções</option><option>Arte digital</option><option>Fotografia</option><option>Colecionáveis</option></select><label htmlFor="network">Rede</label><select id="network" value={search.network} onChange={e => update({ network: e.target.value })}><option value="">Todas as redes</option><option>Ethereum</option><option>Polygon</option></select><button className="text-button" onClick={() => update({ collection: '', network: '' })}>Limpar filtros</button></aside>
      <div><div className="catalog-tools"><div><span className="active-tab">Todos os NFTs</span> <SlidersHorizontal className="filter-icon" size={18} /></div><label className="sort">Ordenar por: <select value={search.sort} onChange={e => update({ sort: e.target.value })}><option value="recent">Listados recentemente</option><option value="price-asc">Menor preço</option><option value="price-desc">Maior preço</option></select></label></div>
      <label className="search" htmlFor="busca"><Search size={19} /><span className="sr-only">Buscar NFTs</span><input id="busca" type="search" placeholder="Explorar coleções" value={search.q} onChange={e => update({ q: e.target.value })} /></label>
      {query.isPending ? <div className="grid" aria-label="Carregando catálogo">{Array.from({ length: 9 }, (_, i) => <div key={i} className="skeleton" />)}</div> : query.isError ? <div role="alert"><p>Não foi possível carregar os NFTs.</p><button onClick={() => query.refetch()}>Tentar novamente</button></div> : query.data.items.length === 0 ? <p role="status">Nenhum NFT encontrado para estes filtros.</p> : <><p className="result-count" aria-live="polite">{query.data.total} NFTs encontrados {query.isFetching ? '· Atualizando…' : ''}</p><div className="grid">{query.data.items.map(nft => <NftCard key={nft.id} nft={nft} />)}</div><nav className="pagination" aria-label="Paginação">{Array.from({ length: query.data.pages }, (_, i) => <button key={i} aria-current={search.page === i + 1 ? 'page' : undefined} onClick={() => update({ page: i + 1 })}>{i + 1}</button>)}</nav></>}
      </div>
    </section>
  </main>
}

function Detail() {
  const { nftId } = detailRoute.useParams()
  const query = useQuery({ queryKey: ['nft', nftId], queryFn: ({ signal }) => getNft(nftId, signal), retry: false })
  const cart = useQuery({ queryKey: ['cart'], queryFn: ({ signal }) => getCart(signal) })
  const add = useMutation({
    mutationFn: (quantity: number) => setCartItem(nftId, quantity),
    onSuccess: data => queryClient.setQueryData(['cart'], data),
  })
  if (query.isPending) return <main className="shell detail"><div className="skeleton" aria-label="Carregando NFT" /></main>
  if (query.isError) return <main className="shell detail"><h1>NFT não encontrado</h1><p>Confira o endereço ou volte ao catálogo.</p><Link to="/" search={{ q: '', collection: '', network: '', sort: 'recent', page: 1 }}>Voltar ao início</Link></main>
  const nft = query.data
  const current = cart.data?.items.find(item => item.nft.id === nft.id)?.quantity ?? 0
  return <main className="shell detail"><Link to="/" search={{ q: '', collection: '', network: '', sort: 'recent', page: 1 }}>Início / Mercado</Link><div className="detail-layout"><img src={nft.image} alt={`Arte digital ${nft.name}`} /><div><h1>{nft.name}</h1><p>{nft.collection} · {nft.network}</p><strong className="price">{nft.price} ETH</strong><p>Disponibilidade: {nft.available} edições</p><p>Explore arte digital selecionada para sua coleção.</p><button className="button" disabled={cart.isPending || cart.isError || add.isPending || current >= nft.available} onClick={() => add.mutate(current + 1)}>Adicionar ao carrinho</button>{add.isSuccess && <p role="status">NFT adicionado ao carrinho. <Link to="/carrinho">Ver carrinho</Link></p>}{(add.isError || cart.isError) && <p role="alert">Não foi possível atualizar o carrinho. Tente novamente.</p>}{current >= nft.available && <p>Limite de edições atingido.</p>}</div></div></main>
}

function CartPage() {
  const [couponInput, setCouponInput] = React.useState('')
  const [coupon, setCoupon] = React.useState('')
  const cart = useQuery({ queryKey: ['cart'], queryFn: ({ signal }) => getCart(signal) })
  const quote = useQuery({
    queryKey: ['quote', cart.data?.items, coupon],
    queryFn: ({ signal }) => getQuote(coupon, signal),
    enabled: !!cart.data?.items.length,
  })
  const applyCoupon = useMutation({
    mutationFn: (code: string) => getQuote(code, new AbortController().signal),
    onSuccess: result => { setCoupon(result.coupon ?? ''); setCouponInput(result.coupon ?? '') },
  })
  const change = useMutation({
    mutationFn: ({ id, quantity }: { id: string; quantity: number }) => quantity === 0 ? removeCartItem(id) : setCartItem(id, quantity),
    onSuccess: data => queryClient.setQueryData(['cart'], data),
  })
  return <main className="shell detail"><h1>Carrinho de NFTs</h1>
    {cart.isPending ? <div className="skeleton" aria-label="Carregando carrinho" /> : cart.isError ? <div role="alert"><p>Não foi possível carregar o carrinho.</p><button onClick={() => cart.refetch()}>Tentar novamente</button></div> : cart.data.items.length === 0 ? <p>Seu carrinho está vazio. <Link to="/" search={{ q: '', collection: '', network: '', sort: 'recent', page: 1 }}>Explorar NFTs</Link></p> :
      <div className="cart-layout"><div className="cart-items">{cart.data.items.map(({ nft, quantity }) => <article className="cart-item" key={nft.id}><img src={nft.image} alt="" /><div><Link to="/nft/$nftId" params={{ nftId: nft.id }}><strong>{nft.name}</strong></Link><p>{nft.price} ETH por edição</p><div className="quantity"><button aria-label={`Diminuir quantidade de ${nft.name}`} disabled={change.isPending || quantity <= 1} onClick={() => change.mutate({ id: nft.id, quantity: quantity - 1 })}>−</button><span aria-label={`Quantidade de ${nft.name}`}>{quantity}</span><button aria-label={`Aumentar quantidade de ${nft.name}`} disabled={change.isPending || quantity >= nft.available} onClick={() => change.mutate({ id: nft.id, quantity: quantity + 1 })}>+</button></div></div><strong className="price">{formatEth(parseEth(nft.price) * BigInt(quantity))} ETH</strong><button disabled={change.isPending} onClick={() => change.mutate({ id: nft.id, quantity: 0 })}>Remover</button></article>)}{change.isError && <p role="alert">Não foi possível atualizar o carrinho. Tente novamente.</p>}</div><aside className="cart-summary"><h2>Resumo da carteira</h2><form className="coupon" onSubmit={event => { event.preventDefault(); applyCoupon.mutate(couponInput) }}><label htmlFor="coupon">Código promocional</label><div><input id="coupon" value={couponInput} onChange={event => setCouponInput(event.target.value)} placeholder="Digite o código" required /><button type="submit" disabled={applyCoupon.isPending}>Aplicar</button></div></form>{applyCoupon.isError && <p role="alert">{axios.isAxiosError(applyCoupon.error) ? applyCoupon.error.response?.data?.message ?? 'Não foi possível validar o cupom.' : 'Não foi possível validar o cupom.'}</p>}{coupon && <p role="status">Cupom {coupon} aplicado. <button className="text-button" onClick={() => { setCoupon(''); setCouponInput(''); applyCoupon.reset() }}>Remover cupom</button></p>}{quote.isPending ? <div className="quote-skeleton skeleton" aria-label="Calculando resumo" /> : quote.isError ? <div role="alert"><p>Não foi possível calcular o resumo.</p><button onClick={() => quote.refetch()}>Tentar novamente</button></div> : <dl className="quote"><div><dt>Subtotal</dt><dd>{quote.data.subtotal} ETH</dd></div><div><dt>Desconto</dt><dd>− {quote.data.discount} ETH</dd></div><div><dt>Taxa de rede</dt><dd>{quote.data.networkFee} ETH</dd></div><div><dt>Total</dt><dd>{quote.data.total} ETH</dd></div></dl>}<p>Pagamento em desenvolvimento.</p></aside></div>}
  </main>
}

async function start() {
  const { worker } = await import('./mocks/browser')
  await worker.start({ onUnhandledRequest: 'bypass' })
  ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><QueryClientProvider client={queryClient}><RouterProvider router={router} /></QueryClientProvider></React.StrictMode>)
}
void start()
