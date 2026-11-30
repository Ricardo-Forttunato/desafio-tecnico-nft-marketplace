import React from 'react'
import ReactDOM from 'react-dom/client'
import axios from 'axios'
import { QueryClient, QueryClientProvider, useMutation, useQuery } from '@tanstack/react-query'
import { createRootRoute, createRoute, createRouter, Link, Outlet, redirect, RouterProvider } from '@tanstack/react-router'
import { Heart, Search, ShoppingCart, UserRound, Eye, EyeOff, ChevronLeft, Trash2, MapPin, BadgePercent, Download, TriangleAlert, LogOut } from 'lucide-react'
import { configureSessionRecovery, getCart, getCatalog, getFavorites, getNft, getQuote, getSession, login, logout, register, removeCartItem, setCartItem, setFavorite, type CatalogSearch } from './api'
import { formatEth, parseEth } from './money'
import { ProfilePage, WalletsPage } from './account'
import { CheckoutPage, ReceiptPage } from './checkout'
import { RealtimeProvider, useRealtime } from './realtime'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from './components/ui/dialog'
import { Button } from './components/ui/button'
import type { CatalogResponse, Nft, User } from './types'
import '@fontsource-variable/roboto-mono'
import './styles.css'

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: true } } })
function priceParameter(value: unknown): string {
  return typeof value === 'string' && /^\d+(\.\d{1,18})?$/.test(value) ? value : ''
}
const rootRoute = createRootRoute({ component: Layout, notFoundComponent: () => <main className="shell"><h1>Página não encontrada</h1><Link to="/" search={{ q: '', collection: '', network: '', sort: 'recent', page: 1 }}>Voltar ao início</Link></main> })
const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  validateSearch: (raw: Record<string, unknown>): CatalogSearch => {
    const minPrice = priceParameter(raw.minPrice)
    const maxPrice = priceParameter(raw.maxPrice)
    const validRange = !minPrice || !maxPrice || parseEth(minPrice) <= parseEth(maxPrice)
    return {
      q: typeof raw.q === 'string' ? raw.q : '',
      collection: typeof raw.collection === 'string' ? raw.collection : '',
      network: typeof raw.network === 'string' ? raw.network : '',
      tab: raw.tab === 'new' || raw.tab === 'trending' ? raw.tab : '',
      sort: typeof raw.sort === 'string' ? raw.sort : 'recent',
      page: Number.isInteger(Number(raw.page)) && Number(raw.page) > 0 ? Number(raw.page) : 1,
      minPrice: validRange ? minPrice : '',
      maxPrice: validRange ? maxPrice : '',
    }
  },
  component: Home,
})
const detailRoute = createRoute({ getParentRoute: () => rootRoute, path: '/nft/$nftId', component: Detail })
const cartRoute = createRoute({ getParentRoute: () => rootRoute, path: '/carrinho', component: CartPage })
const loginRoute = createRoute({ getParentRoute: () => rootRoute, path: '/entrar', component: () => <AuthPage mode="login" /> })
const registerRoute = createRoute({ getParentRoute: () => rootRoute, path: '/cadastro', component: () => <AuthPage mode="register" /> })
async function requireAccount(next: string) {
  const user = await getSession(new AbortController().signal)
  queryClient.setQueryData(['session'], user)
  if (!user) { sessionStorage.setItem('kurio:pending-account', next); throw redirect({ to: '/entrar' }) }
}
const profileRoute = createRoute({ getParentRoute: () => rootRoute, path: '/perfil', beforeLoad: () => requireAccount('perfil'), component: () => <AccountPage page="perfil" /> })
const walletsRoute = createRoute({ getParentRoute: () => rootRoute, path: '/carteiras', beforeLoad: () => requireAccount('carteiras'), component: () => <AccountPage page="carteiras" /> })
const checkoutRoute = createRoute({ getParentRoute: () => rootRoute, path: '/pagamento', beforeLoad: () => requireAccount('pagamento'), component: CheckoutRoutePage })
const orderRoute = createRoute({ getParentRoute: () => rootRoute, path: '/pedidos/$orderId', beforeLoad: ({ params }) => requireAccount(`pedido:${params.orderId}`), component: OrderRoutePage })
const constructionRoute = createRoute({ getParentRoute: () => rootRoute, path: '/em-construcao', validateSearch: (raw: Record<string, unknown>) => ({ assunto: typeof raw.assunto === 'string' ? raw.assunto.slice(0, 150) : '' }), component: ConstructionPage })
const router = createRouter({
  routeTree: rootRoute.addChildren([indexRoute, detailRoute, cartRoute, loginRoute, registerRoute, profileRoute, walletsRoute, checkoutRoute, orderRoute, constructionRoute]),
  defaultPreload: 'intent',
  parseSearch: input => Object.fromEntries(new URLSearchParams(input)),
  stringifySearch: search => {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(search)) if (value !== undefined && value !== null && value !== '') params.set(key, String(value))
    const result = params.toString()
    return result ? `?${result}` : ''
  },
})
declare module '@tanstack/react-router' { interface Register { router: typeof router } }

function ConstructionPage() {
  const { assunto } = constructionRoute.useSearch()
  return <main className="shell construction-page"><h1>Em construção</h1>{assunto && <h2>{assunto}</h2>}<p>Estamos preparando este conteúdo. Volte em breve para conhecer as novidades.</p><Link className="button" to="/" search={{ q: '', collection: '', network: '', sort: 'recent', page: 1 }}>Voltar ao início</Link></main>
}

function useCart() {
  const session = useQuery({ queryKey: ['session'], queryFn: ({ signal }) => getSession(signal), retry: false })
  const cartKey = ['cart', session.data?.id ?? 'guest'] as const
  const cart = useQuery({ queryKey: cartKey, queryFn: ({ signal }) => getCart(signal), enabled: session.isSuccess })
  return { cart, cartKey, session }
}

function clearPrivateCache() {
  void queryClient.cancelQueries({ queryKey: ['session'] })
  void queryClient.cancelQueries({ predicate: query => ['cart', 'quote', 'favorites', 'profile', 'wallets', 'order', 'pending-order'].includes(String(query.queryKey[0])) })
  queryClient.removeQueries({ predicate: query => ['cart', 'quote', 'favorites', 'profile', 'wallets', 'order', 'pending-order'].includes(String(query.queryKey[0])) })
}

function SearchIcon() {
  return <><img src="/assets/icons/search-desktop.svg" className="desktop-icon" width="20" height="20" alt="" aria-hidden="true" /><img src="/assets/icons/search-mobile.svg" className="mobile-icon" width="22" height="22" alt="" aria-hidden="true" /></>
}
function CartIcon() {
  return <><img src="/assets/icons/cart-desktop.svg" className="desktop-icon" width="24" height="24" alt="" aria-hidden="true" /><img src="/assets/icons/cart-mobile.svg" className="mobile-icon" alt="" aria-hidden="true" /></>
}
function AccountIcon() {
  return <><UserRound size={20} className="desktop-icon" aria-hidden="true" /><img src="/assets/icons/user-mobile.svg" className="mobile-icon" alt="" aria-hidden="true" /></>
}

configureSessionRecovery(
  () => queryClient.getQueryData<User | null>(['session'])?.id ?? null,
  (url, method) => {
    const path = router.state.location.pathname
    const nft = path.match(/^\/nft\/([^/]+)$/)
    if (nft && url.startsWith('/favorites/') && method === 'put') sessionStorage.setItem('kurio:pending-favorite', decodeURIComponent(nft[1]))
    else if (nft) sessionStorage.setItem('kurio:pending-account', `nft:${decodeURIComponent(nft[1])}`)
    else if (path === '/pagamento' || path === '/perfil' || path === '/carteiras') sessionStorage.setItem('kurio:pending-account', path.slice(1))
    else if (path === '/carrinho') sessionStorage.setItem('kurio:pending-account', 'carrinho')
    else if (path.startsWith('/pedidos/')) sessionStorage.setItem('kurio:pending-account', `pedido:${decodeURIComponent(path.slice('/pedidos/'.length))}`)
    else if (path === '/') sessionStorage.setItem('kurio:pending-catalog', router.state.location.searchStr)
    sessionStorage.setItem('kurio:session-expired', '1')
    clearPrivateCache()
    queryClient.setQueryData(['session'], null)
    void router.navigate({ to: '/entrar' })
  },
)

function Layout() {
  const { cart, session } = useCart()
  const realtime = useRealtime()
  const signOut = useMutation({ mutationFn: logout, onSuccess: () => { clearPrivateCache(); queryClient.setQueryData(['session'], null); if (router.state.location.pathname === '/perfil' || router.state.location.pathname === '/carteiras') void router.navigate({ to: '/' , search: { q: '', collection: '', network: '', sort: 'recent', page: 1 } }) } })
  const count = cart.data?.items.reduce((total, item) => total + item.quantity, 0) ?? 0
  return <><header className="site-header shell"><Link to="/" search={{ q: '', collection: '', network: '', sort: 'recent', page: 1 }} className="logo">KURIO</Link><nav aria-label="Navegação principal"><Link to="/" search={{ q: '', collection: '', network: '', sort: 'recent', page: 1 }}>Início</Link><a href="/#catalogo">Mercado</a><Link className="nav-pending" to="/em-construcao" search={{ assunto: 'Criadores' }}>Criadores</Link><Link className="nav-pending" to="/em-construcao" search={{ assunto: 'Aprenda' }}>Aprenda</Link></nav><div className="header-actions"><a href="/#busca" aria-label="Buscar NFTs"><SearchIcon /></a><Link to="/carrinho" aria-label={`Carrinho: ${count} itens`}><CartIcon /> {count > 0 && <span className="cart-badge" aria-hidden="true">{count}</span>}</Link>{session.isPending ? <span>Carregando sessão…</span> : session.isError ? <button onClick={() => session.refetch()}>Recarregar sessão</button> : session.data ? <><Link to="/perfil" className="session-name">{session.data.name}</Link><Link to="/perfil" className="account-link" aria-label="Meu perfil"><AccountIcon /></Link><button className="text-button" disabled={signOut.isPending} onClick={() => signOut.mutate()}>Sair</button></> : <Link to="/entrar" className="account-link login-link"><img src="/assets/icons/login-desktop.svg" className="desktop-icon" alt="" aria-hidden="true" /><img src="/assets/icons/user-mobile.svg" className="mobile-icon" alt="" aria-hidden="true" /> Entrar</Link>}</div></header>{signOut.isError && <p role="alert" className="shell">Não foi possível sair. Tente novamente.</p>}<span className={realtime.connected ? 'sr-only' : 'shell connection-state'}>{realtime.connected ? 'Atualizações em tempo real conectadas' : 'Tempo real desconectado'}</span>{realtime.notice && <p className={realtime.notice === 'Conexão restabelecida. Dados atualizados.' ? 'shell realtime-notice realtime-restored' : 'shell realtime-notice'} role="status">{realtime.notice}</p>}<Outlet /><SiteFooter /></>
}

function SiteFooter() {
  const unavailable = 'Indisponível nesta demonstração'
  const isMobile = React.useSyncExternalStore(subscribeMobile, isMobileViewport, () => false)
  return <footer className="shell footer">
    <div className="footer-intro">
      <div><strong>W</strong><h2>Segurança da carteira</h2><p>Proteja sua carteira e colecione arte digital verificada com confiança.</p></div>
      <div><strong>C</strong><h2>Criadores em destaque</h2><p>Conheça artistas, estúdios e comunidades que moldam a cultura digital na rede.</p></div>
      <div><strong>D</strong><h2>Alertas de lançamentos</h2><p>Receba calendários de cunhagem, novidades de listas de acesso e análises do mercado.</p></div>
      <div className="footer-newsletter"><h2>Antecipe-se ao próximo lançamento</h2><div className="newsletter-fields"><input type="email" aria-label="Endereço para lançamentos" placeholder="digite seu e-mail..." disabled /><button type="button" disabled>Enviar</button></div><p>Receba lançamentos selecionados, histórias de criadores e novidades do mercado.</p><small>{unavailable}</small></div>
    </div>
    <div className="footer-brand"><strong>KURIO</strong><span>Feito para colecionadores,<br />criadores e cultura</span><span>contato@email.com</span><span>+55 11 4002 8922</span></div>
    <div className="footer-columns">
      <div><details open={!isMobile || undefined}><summary><h2>Meu perfil</h2></summary><Link to="/perfil">Meu perfil</Link>{['Minha coleção', 'Atividade', 'Estúdio do criador', 'Lista de interesse'].map(item => <Link key={item} to="/em-construcao" search={{ assunto: item }}>{item}</Link>)}</details></div>
      <div><details open={!isMobile || undefined}><summary><h2>Central de ajuda</h2></summary>{['Central de ajuda', 'Como comprar NFTs', 'Carteira e segurança', 'Política do mercado', 'Denunciar item'].map(item => <Link key={item} to="/em-construcao" search={{ assunto: item }}>{item}</Link>)}</details></div>
      <div><details open={!isMobile || undefined}><summary><h2>Coleções</h2></summary>{['Arte digital', 'Fotografia', 'Música', 'Arte 3D', 'Utilidade'].map(collection => <Link key={collection} to="/" search={{ q: '', collection, network: '', sort: 'recent', page: 1 }} hash="catalogo">{collection}</Link>)}</details></div>
      <div><h2>Redes sociais</h2><div className="footer-social" role="img" aria-label="Redes sociais indisponíveis nesta demonstração">{['facebook', 'instagram', 'twitter', 'linkedin', 'youtube'].map(name => <img key={name} src={`/assets/icons/social-${name}.svg`} alt="" aria-hidden="true" />)}</div><h2>Carteiras compatíveis</h2><p className="footer-wallets">METAMASK · WALLETCONNECT · COINBASE</p></div>
    </div>
    <small>© 2026 Kurio. Propriedade digital para todos.</small>
  </footer>
}

function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const [message, setMessage] = React.useState('')
  const [showPassword, setShowPassword] = React.useState(false)
  const [showConfirmation, setShowConfirmation] = React.useState(false)
  const isMobile = React.useSyncExternalStore(subscribeMobile, isMobileViewport, () => false)
  const auth = useMutation({
    mutationFn: ({ name, email, password }: { name: string; email: string; password: string }) => mode === 'login' ? login(email, password) : register(name, email, password),
    onSuccess: user => {
      clearPrivateCache()
      queryClient.setQueryData(['session'], user)
      const pending = sessionStorage.getItem('kurio:pending-favorite')
      const destination = sessionStorage.getItem('kurio:pending-account')
      const catalogSearch = sessionStorage.getItem('kurio:pending-catalog')
      sessionStorage.removeItem('kurio:pending-account')
      sessionStorage.removeItem('kurio:pending-catalog')
      sessionStorage.removeItem('kurio:session-expired')
      if (pending) void router.navigate({ to: '/nft/$nftId', params: { nftId: pending } })
      else {
        if (destination === 'perfil') void router.navigate({ to: '/perfil' })
        else if (destination === 'carteiras') void router.navigate({ to: '/carteiras' })
        else if (destination === 'pagamento') void router.navigate({ to: '/pagamento' })
        else if (destination === 'carrinho') void router.navigate({ to: '/carrinho' })
        else if (destination?.startsWith('nft:')) void router.navigate({ to: '/nft/$nftId', params: { nftId: destination.slice(4) } })
        else if (destination?.startsWith('pedido:')) void router.navigate({ to: '/pedidos/$orderId', params: { orderId: destination.slice(7) } })
        else {
          const params = new URLSearchParams(catalogSearch ?? '')
          const tab = params.get('tab')
          void router.navigate({ to: '/', search: { q: params.get('q') ?? '', collection: params.get('collection') ?? '', network: params.get('network') ?? '', tab: tab === 'new' || tab === 'trending' ? tab : '', sort: params.get('sort') ?? 'recent', page: Math.max(1, Number(params.get('page')) || 1), minPrice: params.get('minPrice') ?? '', maxPrice: params.get('maxPrice') ?? '' } })
        }
      }
    },
  })
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    const password = String(values.get('password') ?? '')
    if (mode === 'register' && password !== values.get('confirm')) { setMessage('As senhas não coincidem.'); return }
    setMessage('')
    auth.mutate({ name: String(values.get('name') ?? ''), email: String(values.get('email') ?? ''), password })
  }
  const error = message || (auth.isError ? (axios.isAxiosError(auth.error) ? auth.error.response?.data?.message ?? 'Não foi possível conectar. Tente novamente.' : 'Não foi possível conectar. Tente novamente.') : '')
  const content = <section className="auth-panel">
    {isMobile ? <Link to="/" search={{ q: '', collection: '', network: '', sort: 'recent', page: 1 }} className="auth-logo">KURIO</Link> : <nav className="auth-tabs" aria-label="Conta"><Link to="/entrar">Entrar</Link><Link to="/cadastro">Criar conta</Link></nav>}
    {isMobile ? <h1>{mode === 'login' ? 'Entrar' : 'Criar perfil de colecionador'}</h1> : <DialogTitle className="sr-only">{mode === 'login' ? 'Entrar' : 'Criar conta'}</DialogTitle>}
    {!isMobile && <DialogDescription>{mode === 'login' ? 'Entre para gerenciar sua carteira, coleção e perfil de criador.' : 'Crie seu perfil de colecionador e conecte uma carteira quando quiser.'}</DialogDescription>}
    {sessionStorage.getItem('kurio:session-expired') === '1' && <p role="status">Sua sessão expirou. Entre novamente para continuar.</p>}
    <form onSubmit={submit} className="auth-form">
      {mode === 'register' && <><label className="sr-only" htmlFor="name">Nome de usuário</label><input id="name" name="name" placeholder="Nome de usuário" autoComplete="name" minLength={2} required /></>}
      <label className="sr-only" htmlFor="email">E-mail</label><input id="email" name="email" type="email" placeholder={mode === 'login' ? 'contato@email.com' : 'Digite seu e-mail'} autoComplete="email" required />
      <label className="sr-only" htmlFor="password">Senha</label><div className="auth-password"><input id="password" name="password" type={showPassword ? 'text' : 'password'} placeholder="Senha" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={8} required aria-describedby={error ? 'auth-error' : undefined} /><button type="button" aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'} aria-pressed={showPassword} onClick={() => setShowPassword(value => !value)}>{showPassword ? <Eye size={18} /> : <EyeOff size={18} />}</button></div>
      {mode === 'register' && <><label className="sr-only" htmlFor="confirm">Confirmar senha</label><div className="auth-password"><input id="confirm" name="confirm" type={showConfirmation ? 'text' : 'password'} placeholder="Confirmar senha" autoComplete="new-password" minLength={8} required aria-describedby={error ? 'auth-error' : undefined} /><button type="button" aria-label={showConfirmation ? 'Ocultar confirmação de senha' : 'Mostrar confirmação de senha'} aria-pressed={showConfirmation} onClick={() => setShowConfirmation(value => !value)}>{showConfirmation ? <Eye size={18} /> : <EyeOff size={18} />}</button></div></>}
      {mode === 'login' && <button type="button" className="auth-forgot" disabled title="Recuperação de senha indisponível nesta demonstração">Esqueceu a senha?</button>}
      {error && <p id="auth-error" role="alert">{error}</p>}
      <button className="button" type="submit" aria-label={mode === 'register' ? 'Criar conta' : undefined} disabled={auth.isPending}>{auth.isPending ? 'Aguarde…' : mode === 'login' ? 'Entrar' : isMobile ? 'Criar perfil' : 'Criar conta'}</button>
    </form>
    <div className="auth-social"><div className="auth-social-divider"><span>Ou continue com</span></div><button type="button" disabled title="Login com Google indisponível nesta demonstração"><span className="google-mark" aria-hidden="true">G</span>Continuar com Google</button><button type="button" disabled title="Login com Facebook indisponível nesta demonstração"><span className="facebook-mark" aria-hidden="true">f</span>Continuar com Facebook</button><small>Login social indisponível nesta demonstração.</small></div>
    {isMobile && <p className="auth-switch">{mode === 'login' ? <>Novo na Kurio? <Link to="/cadastro">Crie uma conta</Link></> : <>Já tem uma conta? <Link to="/entrar">Entre</Link></>}</p>}
  </section>
  if (isMobile) return <main className="shell auth-page">{content}</main>
  return <><HomeContent search={{ q: '', collection: '', network: '', sort: 'recent', page: 1 }} update={() => {}} /><Dialog open onOpenChange={open => { if (!open) void router.navigate({ to: '/', search: { q: '', collection: '', network: '', sort: 'recent', page: 1 } }) }}><DialogContent className="auth-dialog" closeLabel="Fechar acesso">{content}</DialogContent></Dialog></>
}

function CheckoutRoutePage() {
  const session = useQuery({ queryKey: ['session'], queryFn: ({ signal }) => getSession(signal), retry: false })
  return session.data ? <CheckoutPage key={session.data.id} userId={session.data.id} openOrder={id => { void router.navigate({ to: '/pedidos/$orderId', params: { orderId: id } }) }} /> : <main className="shell detail"><p>Entre para continuar.</p><Link to="/entrar">Entrar</Link></main>
}
function OrderRoutePage() {
  const { orderId } = orderRoute.useParams()
  const session = useQuery({ queryKey: ['session'], queryFn: ({ signal }) => getSession(signal), retry: false })
  return session.data ? <ReceiptPage userId={session.data.id} orderId={orderId} /> : <main className="shell detail"><p>Entre para acessar o pedido.</p><Link to="/entrar">Entrar</Link></main>
}

function AccountPage({ page }: { page: 'perfil' | 'carteiras' }) {
  const session = useQuery({ queryKey: ['session'], queryFn: ({ signal }) => getSession(signal), retry: false })
  const signOut = useMutation({ mutationFn: logout, onSuccess: () => { clearPrivateCache(); queryClient.setQueryData(['session'], null); void router.navigate({ to: '/', search: { q: '', collection: '', network: '', sort: 'recent', page: 1 } }) } })
  if (!session.data) return <main className="shell detail"><p>Entre para acessar sua conta.</p><Link to="/entrar">Entrar</Link></main>
  return <main className="shell account-layout"><nav className="account-nav" aria-label="Minha conta"><h2>Meu perfil</h2><Link to="/perfil"><UserRound aria-hidden="true" />Dados do perfil</Link><Link to="/carteiras"><MapPin aria-hidden="true" />Carteiras</Link>{[{ label: 'Atividade', icon: ShoppingCart }, { label: 'Lista de interesse', icon: Heart }, { label: 'Ofertas', icon: BadgePercent }, { label: 'Arquivos baixados', icon: Download }, { label: 'Suporte', icon: TriangleAlert }].map(({ label, icon: Icon }) => <Link key={label} to="/em-construcao" search={{ assunto: label }}><Icon aria-hidden="true" />{label}</Link>)}<button className="account-signout" type="button" aria-label="Encerrar sessão" disabled={signOut.isPending} onClick={() => signOut.mutate()}><LogOut aria-hidden="true" />Sair</button>{signOut.isError && <p role="alert">Não foi possível sair. Tente novamente.</p>}</nav><div>{page === 'perfil' ? <ProfilePage userId={session.data.id} /> : <WalletsPage userId={session.data.id} />}</div></main>
}

function NftCard({ nft, allowFavorite = false }: { nft: Nft; allowFavorite?: boolean }) {
  const isMobile = React.useSyncExternalStore(subscribeMobile, isMobileViewport, () => false)
  return <article className="card"><Link to="/nft/$nftId" params={{ nftId: nft.id }}><div className="card-image"><img src={nft.image} alt={`Arte digital ${nft.name}`} loading="lazy" /></div><h3>{nft.name}</h3><strong>{nft.price} ETH</strong></Link>{allowFavorite && isMobile && <div className="card-favorite"><FavoriteButton nftId={nft.id} /></div>}</article>
}

function subscribeMobile(callback: () => void) {
  const media = window.matchMedia('(max-width: 800px)')
  media.addEventListener('change', callback)
  return () => media.removeEventListener('change', callback)
}
function isMobileViewport() { return window.matchMedia('(max-width: 800px)').matches }

const collections = ['Arte digital', 'Fotografia', 'Música', 'Arte 3D', 'Colecionáveis', 'Generativa', 'Jogos', 'Assinaturas', 'Utilidade']
const networks = ['Ethereum', 'Polygon', 'Solana']

function toggleFilter(current: string, value: string) {
  const selected = current ? current.split(',') : []
  return (selected.includes(value) ? selected.filter(item => item !== value) : [...selected, value]).join(',')
}

type FilterFacets = CatalogResponse['facets'] | undefined

function PriceFilter({ search, update }: { search: CatalogSearch; update: (value: Partial<CatalogSearch>) => void }) {
  const [minPrice, setMinPrice] = React.useState(search.minPrice ?? '')
  const [maxPrice, setMaxPrice] = React.useState(search.maxPrice ?? '')
  const [error, setError] = React.useState('')
  const sliderValue = (value: string, fallback: number) => priceParameter(value) ? Math.min(Number(value), 12.3) : fallback
  const displayPrice = (value: string, fallback: string) => {
    if (!priceParameter(value)) return fallback
    const [whole, fraction = ''] = value.split('.')
    return whole + ',' + fraction.padEnd(2, '0')
  }
  function applyPrice(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const min = minPrice.trim()
    const max = maxPrice.trim()
    if ((min && !priceParameter(min)) || (max && !priceParameter(max))) { setError('Use valores decimais com até 18 casas.'); return }
    if (min && max && parseEth(min) > parseEth(max)) { setError('O preço mínimo não pode ser maior que o máximo.'); return }
    setError('')
    update({ minPrice: min, maxPrice: max })
  }
  return <form className="price-filter" onSubmit={applyPrice} noValidate>
    <h2>Faixa de preço</h2>
    <div className="price-sliders"><input type="range" aria-label="Ajustar preço mínimo" min="0" max="12.3" step="0.01" value={sliderValue(minPrice, 0)} onChange={event => setMinPrice(event.target.value)} /><input type="range" aria-label="Ajustar preço máximo" min="0" max="12.3" step="0.01" value={sliderValue(maxPrice, 12.3)} onChange={event => setMaxPrice(event.target.value)} /></div>
    <p className="price-hint">Preço: {displayPrice(minPrice, '0,00')} - {displayPrice(maxPrice, 'sem limite')} ETH</p>
    {error && <p id="price-error" role="alert">{error}</p>}
    <button className="filter-apply" type="submit">Aplicar</button>
    <details className="price-precise"><summary>Informar valores exatos</summary><div><label htmlFor="min-price">Preço mínimo em ETH</label><input id="min-price" name="minPrice" inputMode="decimal" value={minPrice} placeholder="0.00" aria-describedby={error ? 'price-error' : undefined} onChange={event => setMinPrice(event.target.value)} /><label htmlFor="max-price">Preço máximo em ETH</label><input id="max-price" name="maxPrice" inputMode="decimal" value={maxPrice} placeholder="Sem limite" aria-describedby={error ? 'price-error' : undefined} onChange={event => setMaxPrice(event.target.value)} /></div></details>
  </form>
}

function CatalogFilters({ search, update, facets }: { search: CatalogSearch; update: (value: Partial<CatalogSearch>) => void; facets: FilterFacets }) {
  const [resetCount, setResetCount] = React.useState(0)
  return <div className="filters">
    <section className="filter-section" aria-labelledby="collections-heading"><h2 id="collections-heading">Coleções</h2><div className="filter-list">{collections.map(collection => <button key={collection} type="button" aria-pressed={search.collection.split(',').includes(collection)} onClick={() => update({ collection: toggleFilter(search.collection, collection) })}><span>{collection}</span>{facets && <span aria-hidden="true">({facets.collections[collection] ?? 0})</span>}</button>)}</div></section>
    <PriceFilter key={(search.minPrice ?? '') + ':' + (search.maxPrice ?? '') + ':' + resetCount} search={search} update={update} />
    <section className="filter-section" aria-labelledby="networks-heading"><h2 id="networks-heading">Rede</h2><div className="filter-list">{networks.map(network => <button key={network} type="button" aria-pressed={search.network.split(',').includes(network)} onClick={() => update({ network: toggleFilter(search.network, network) })}><span>{network}</span>{facets && <span aria-hidden="true">({facets.networks[network] ?? 0})</span>}</button>)}</div></section>
    <button className="text-button" type="button" onClick={() => { setResetCount(value => value + 1); update({ collection: '', network: '', tab: '', minPrice: '', maxPrice: '' }) }}>Limpar filtros</button>
  </div>
}

function Home() {
  const search = indexRoute.useSearch()
  const navigate = indexRoute.useNavigate()
  const update = (values: Partial<CatalogSearch>) => navigate({ search: old => ({ ...old, ...values, page: values.page ?? 1 }) })
  return <HomeContent search={search} update={update} />
}

function MobileFilters({ search, update, facets }: { search: CatalogSearch; update: (values: Partial<CatalogSearch>) => void; facets: FilterFacets }) {
  return <Dialog><DialogTrigger className="filter-trigger" aria-label="Filtros"><img src="/assets/icons/mobile-filter.svg" alt="" aria-hidden="true" /></DialogTrigger><DialogContent><DialogTitle>Filtros</DialogTitle><DialogDescription>Combine coleção, faixa de preço e rede.</DialogDescription><CatalogFilters search={search} update={update} facets={facets} /><SortSelector search={search} update={update} /><DialogClose className="button">Ver resultados</DialogClose></DialogContent></Dialog>
}

function SortSelector({ search, update }: { search: CatalogSearch; update: (values: Partial<CatalogSearch>) => void }) {
  return <label className="sort">Ordenar por: <select value={search.sort} onChange={event => update({ sort: event.target.value })}><option value="recent">Listados recentemente</option><option value="price-asc">Menor preço</option><option value="price-desc">Maior preço</option></select></label>
}

function MobileNavigation() {
  const { cart, session } = useCart()
  const count = cart.data?.items.reduce((total, item) => total + item.quantity, 0) ?? 0
  return <nav className="mobile-navigation" aria-label="Navegação mobile">
    <Link to="/" search={{ q: '', collection: '', network: '', sort: 'recent', page: 1 }} aria-label="Início"><img src="/assets/icons/mobile-nav-home.svg" alt="" /></Link>
    <button type="button" aria-label="Lista de favoritos indisponível" title="Lista de favoritos indisponível nesta demonstração" disabled><img src="/assets/icons/mobile-nav-heart.svg" alt="" /></button>
    <button className="mobile-navigation-center" type="button" aria-label="Leitor indisponível" title="Leitor indisponível nesta demonstração" disabled><img src="/assets/icons/mobile-nav-scan.svg" alt="" /></button>
    <Link to="/carrinho" aria-label={`Carrinho: ${count} itens`}><img src="/assets/icons/mobile-nav-cart.svg" alt="" />{count > 0 && <span className="mobile-cart-count" aria-hidden="true">{count}</span>}</Link>
    {session.data ? <Link to="/perfil" aria-label="Meu perfil"><img src="/assets/icons/mobile-nav-user.svg" alt="" /></Link> : <Link to="/entrar" aria-label="Entrar"><img src="/assets/icons/mobile-nav-user.svg" alt="" /></Link>}
  </nav>
}

function HomeContent({ search, update }: { search: CatalogSearch; update: (values: Partial<CatalogSearch>) => void }) {
  const isMobile = React.useSyncExternalStore(subscribeMobile, isMobileViewport, () => false)
  const query = useQuery({ queryKey: ['nfts', search], queryFn: ({ signal }) => getCatalog(search, signal) })
  return <main className="shell home-page">
    {isMobile && <div className="mobile-search-row"><label className="search" htmlFor="busca"><SearchIcon /><span className="sr-only">Buscar NFTs</span><input id="busca" type="search" placeholder="Explorar coleções" value={search.q} onChange={e => update({ q: e.target.value })} /></label><MobileFilters search={search} update={update} facets={query.data?.facets} /></div>}
    <section className="hero"><div><p className="eyebrow">Bem-vindo à Kurio</p><h1><span className="desktop-hero-copy">SEJA DONO DO FUTURO<br />DA ARTE DIGITAL</span><span className="mobile-hero-copy">SEJA DONO DA<br />CULTURA DIGITAL</span></h1><p className="desktop-hero-copy">Descubra NFTs selecionados de criadores emergentes e consagrados. Colecione arte digital rara, apoie artistas e tenha uma parte da cultura da internet.</p><p className="mobile-hero-copy">Descubra NFTs selecionados de criadores do mundo todo.</p><a className="button" href="#catalogo">EXPLORAR</a></div><div className="hero-art"><img src="/assets/hero.png" alt="Macaco digital com óculos e jaqueta verde" /><img className="hero-secondary" src="/assets/nft-04.png" alt="" /></div><div className="hero-indicators" aria-hidden="true"><span /><span /><span /></div></section>
    <section className="catalog" id="catalogo" aria-label="Catálogo de NFTs">
      {!isMobile && <aside className="catalog-sidebar"><CatalogFilters search={search} update={update} facets={query.data?.facets} /><section className="featured-nft"><h2>NFT em destaque</h2><p>Oferta limitada</p><Link to="/nft/$nftId" params={{ nftId: '2' }}><img src="/assets/nft-18.png" alt="Conheça o NFT Sage Nomad" loading="lazy" /></Link></section></aside>}
      <div><div className="catalog-tools"><div className="catalog-tabs" aria-label="Filtros de destaque">{([{ label: 'Todos os NFTs', value: '' }, { label: 'Novos lançamentos', value: 'new' }, { label: 'Em alta', value: 'trending' }] as const).map(tab => <button key={tab.label} type="button" className={(search.tab ?? '') === tab.value ? 'active-tab' : undefined} aria-pressed={(search.tab ?? '') === tab.value} onClick={() => update({ tab: tab.value })}>{tab.label}</button>)}</div>{!isMobile && <SortSelector search={search} update={update} />}</div>
      {!isMobile && <label className="search" htmlFor="busca"><SearchIcon /><span className="sr-only">Buscar NFTs</span><input id="busca" type="search" placeholder="Explorar coleções" value={search.q} onChange={e => update({ q: e.target.value })} /></label>}
      <h2 className="sr-only">Catálogo de NFTs</h2>
      {query.isPending ? <div className="grid" aria-label="Carregando catálogo">{Array.from({ length: 9 }, (_, i) => <div key={i} className="skeleton" />)}</div> : query.isError ? <div role="alert"><p>Não foi possível carregar os NFTs.</p><button onClick={() => query.refetch()}>Tentar novamente</button></div> : query.data.items.length === 0 ? <p role="status">Nenhum NFT encontrado para estes filtros.</p> : <><p className="result-count" aria-live="polite">{query.data.total} NFTs encontrados {query.isFetching ? '· Atualizando…' : ''}</p><div className="grid">{query.data.items.map(nft => <NftCard key={nft.id} nft={nft} allowFavorite />)}</div><nav className="pagination" aria-label="Paginação">{Array.from({ length: query.data.pages }, (_, i) => <button key={i} aria-current={search.page === i + 1 ? 'page' : undefined} onClick={() => update({ page: i + 1 })}>{i + 1}</button>)}</nav></>}
      </div>
    </section>
    <section className="promotions" aria-label="Destaques do catálogo">
      <article><img src="/assets/nft-17.png" alt="" loading="lazy" /><div><h2>Lançamentos gênesis de edição limitada</h2><p>Colecione edições escassas diretamente dos criadores antes da revelação pública.</p><a className="button" href="#catalogo">Explorar</a></div></article>
      <article><img src="/assets/nft-16.png" alt="" loading="lazy" /><div><h2>Arte digital selecionada e muito mais</h2><p>Explore novos artistas, coleções verificadas e obras digitais.</p><a className="button" href="#catalogo">Explorar</a></div></article>
    </section>
    <section className="home-blog" aria-labelledby="blog-heading"><h2 id="blog-heading">Diário da Cunhagem</h2><p className="home-blog-intro">Histórias, guias e insights para colecionadores sobre o universo da propriedade digital.</p><div className="home-blog-grid">{[
      { image: 'nft-08.png', meta: '12 de setembro  |  Leitura de 6 min', title: 'Como funciona a propriedade de NFTs', description: 'Aprenda a colecionar, negociar e verificar ativos digitais.' },
      { image: 'nft-03.png', meta: '13 de setembro  |  Leitura de 2 min', title: '10 artistas digitais para acompanhar', description: 'Conheça criadores que moldam a cultura digital.' },
      { image: 'nft-04.png', meta: '15 de setembro  |  Leitura de 3 min', title: 'Raridade, atributos e procedência', description: 'Entenda raridade, procedência, direitos autorais e utilidade.' },
      { image: 'nft-09.png', meta: '15 de setembro  |  Leitura de 2 min', title: 'Como proteger sua carteira', description: 'Proteja sua carteira, seus ativos e sua identidade.' },
    ].map(article => <article key={article.title}><img src={'/assets/' + article.image} alt="" loading="lazy" /><div><p className="blog-meta">{article.meta}</p><h3>{article.title}</h3><p>{article.description}</p><Link className="blog-read-more" to="/em-construcao" search={{ assunto: article.title }} aria-label={'Ler mais: ' + article.title}>Ler mais →</Link></div></article>)}</div></section>
    {isMobile && <MobileNavigation />}
  </main>
}

function Detail() {
  const { nftId } = detailRoute.useParams()
  const [editionId, setEditionId] = React.useState('1-50')
  const [quantity, setQuantity] = React.useState(1)
  const query = useQuery({ queryKey: ['nft', nftId], queryFn: ({ signal }) => getNft(nftId, signal), retry: false })
  const { cart, cartKey } = useCart()
  const add = useMutation({
    mutationFn: (value: { quantity: number; editionId: string }) => setCartItem(nftId, value.quantity, value.editionId),
    onSuccess: data => queryClient.setQueryData(cartKey, data),
  })
  if (query.isPending) return <main className="shell detail nft-loading"><div className="skeleton" aria-label="Carregando NFT" /></main>
  if (query.isError) {
    if (axios.isAxiosError(query.error) && query.error.response?.status === 404) return <main className="shell detail"><h1>NFT não encontrado</h1><p>Confira o endereço ou volte ao catálogo.</p><Link to="/" search={{ q: '', collection: '', network: '', sort: 'recent', page: 1 }}>Voltar ao início</Link></main>
    return <main className="shell detail"><h1>Não foi possível carregar o NFT</h1><p role="alert">Verifique a conexão e tente novamente.</p><Button onClick={() => void query.refetch()}>Tentar novamente</Button></main>
  }
  const nft = query.data
  const edition = nft.editions.find(item => item.id === editionId) ?? nft.editions[0]
  const current = cart.data?.items.find(item => item.nft.id === nft.id && item.editionId === edition.id)?.quantity ?? 0
  const remaining = Math.max(0, edition.available - current)
  return <main className="shell detail nft-detail">
    <Link className="detail-breadcrumb" to="/" search={{ q: '', collection: '', network: '', sort: 'recent', page: 1 }}>Início / Mercado</Link>
    <div className="detail-layout">
      <NftGallery key={nft.id} nft={nft} />
      <section className="nft-info" aria-labelledby="nft-title">
        <h1 id="nft-title">{nft.name}</h1>
        <strong className="price nft-price">{nft.price} ETH</strong>
        <h2>Sobre este NFT:</h2>
        <p>Um colecionável digital da coleção {nft.collection}, disponível na rede {nft.network}.</p>
        <fieldset className="edition-selector"><legend>Edição:</legend>{nft.editions.map(item => <button key={item.id} type="button" aria-pressed={edition.id === item.id} disabled={item.available === 0 || add.isPending} onClick={() => { setEditionId(item.id); setQuantity(1); add.reset() }}>{item.label}<span className="sr-only">{item.available === 0 ? ' esgotada' : ` — ${item.available} disponíveis`}</span></button>)}</fieldset>
        <p>Disponibilidade: {edition.available} edições</p>
        <div className="nft-purchase"><div className="detail-quantity"><span id="quantity-label">Quantidade</span><button type="button" aria-label="Diminuir quantidade" disabled={quantity <= 1 || add.isPending} onClick={() => setQuantity(value => value - 1)}>−</button><span aria-live="polite" aria-labelledby="quantity-label">{Math.min(quantity, Math.max(1, remaining))}</span><button type="button" aria-label="Aumentar quantidade" disabled={quantity >= remaining || add.isPending} onClick={() => setQuantity(value => value + 1)}>+</button></div><strong className="price nft-mobile-price">{nft.price} ETH</strong><button className="button nft-buy" disabled={cart.isPending || cart.isError || add.isPending || remaining === 0} onClick={() => add.mutate({ quantity: current + Math.min(quantity, remaining), editionId: edition.id })}>Adicionar ao carrinho</button><FavoriteButton nftId={nft.id} /></div>
        {add.isSuccess && <p role="status">NFT adicionado ao carrinho. <Link to="/carrinho">Ver carrinho</Link></p>}{(add.isError || cart.isError) && <p role="alert">Não foi possível atualizar o carrinho. Tente novamente.</p>}{remaining === 0 && <p>{edition.available === 0 ? 'Edição esgotada.' : 'Limite de edições atingido.'}</p>}
        <dl className="nft-metadata"><div><dt>ID do token:</dt><dd>#{(nft.name.match(/#(\d+)/)?.[1] ?? nft.id).padStart(4, '0')}</dd></div><div><dt>Coleção:</dt><dd>{nft.collection}</dd></div><div><dt>Rede:</dt><dd>{nft.network}</dd></div></dl>
      </section>
    </div>
    <section className="nft-description"><h2>Detalhes do NFT</h2><p>{nft.name} faz parte da coleção {nft.collection} e está disponível na rede {nft.network}. Selecione uma edição para consultar a disponibilidade antes de adicionar ao carrinho.</p></section>
    <RelatedNfts nft={nft} />
  </main>
}

function NftGallery({ nft }: { nft: Nft }) {
  const images = nft.gallery?.length ? nft.gallery : [nft.image]
  const [selected, setSelected] = React.useState(0)
  const image = images[selected] ?? images[0]
  return <section className="nft-gallery" aria-label={`Galeria de ${nft.name}`}>
    <div className="nft-thumbnails">{images.map((src, index) => <button key={`${src}:${index}`} type="button" aria-label={`Ver imagem ${index + 1} de ${nft.name}`} aria-pressed={selected === index} onClick={() => setSelected(index)}><img src={src} alt="" /></button>)}</div>
    <div className="nft-artwork"><img src={image} alt={`Arte digital ${nft.name}`} /><Dialog><DialogTrigger className="nft-zoom" aria-label="Ampliar imagem do NFT"><Search size={22} aria-hidden="true" /></DialogTrigger><DialogContent className="nft-zoom-dialog" closeLabel="Fechar imagem"><DialogTitle className="sr-only">Imagem ampliada de {nft.name}</DialogTitle><DialogDescription className="sr-only">Imagem {selected + 1} de {images.length}.</DialogDescription><img src={image} alt={`Arte digital ${nft.name} ampliada`} /></DialogContent></Dialog></div>
  </section>
}

function RelatedNfts({ nft }: { nft: Nft }) {
  const search: CatalogSearch = { q: '', collection: nft.collection, network: '', sort: 'recent', page: 1 }
  const query = useQuery({ queryKey: ['nfts', search], queryFn: ({ signal }) => getCatalog(search, signal) })
  if (query.isError || (!query.isPending && !query.data.items.some(item => item.id !== nft.id))) return null
  return <section className="nft-related" aria-label="Mais desta coleção"><h2>Mais desta coleção</h2>{query.isPending ? <div className="skeleton" aria-label="Carregando NFTs relacionados" /> : <div className="nft-related-grid">{query.data.items.filter(item => item.id !== nft.id).slice(0, 5).map(item => <NftCard key={item.id} nft={item} />)}</div>}</section>
}

function FavoriteButton({ nftId }: { nftId: string }) {
  const session = useQuery({ queryKey: ['session'], queryFn: ({ signal }) => getSession(signal), retry: false })
  const userId = session.data?.id
  const key = ['favorites', userId] as const
  const favorites = useQuery({ queryKey: key, queryFn: ({ signal }) => getFavorites(signal), enabled: !!userId, retry: false })
  const mutation = useMutation({
    mutationFn: (favorite: boolean) => setFavorite(nftId, favorite, userId ?? ''),
    onMutate: async favorite => {
      await queryClient.cancelQueries({ queryKey: key })
      if (queryClient.getQueryData<{ id: string } | null>(['session'])?.id !== userId) return { previous: undefined, userId }
      const previous = queryClient.getQueryData<string[]>(key)
      queryClient.setQueryData<string[]>(key, old => favorite ? [...(old ?? []).filter(id => id !== nftId), nftId] : (old ?? []).filter(id => id !== nftId))
      return { previous, userId }
    },
    onError: (error, _favorite, context) => {
      if (!context || queryClient.getQueryData<{ id: string } | null>(['session'])?.id !== context.userId) return
      queryClient.setQueryData(key, context.previous)
      if (axios.isAxiosError(error) && error.response?.status === 401) {
        sessionStorage.setItem('kurio:pending-favorite', nftId)
        clearPrivateCache()
        queryClient.setQueryData(['session'], null)
        void router.navigate({ to: '/entrar' })
      }
    },
    onSettled: () => {
      if (queryClient.getQueryData<{ id: string } | null>(['session'])?.id === userId) void queryClient.invalidateQueries({ queryKey: key })
    },
  })
  const { mutate } = mutation
  React.useEffect(() => {
    if (userId && favorites.isSuccess && sessionStorage.getItem('kurio:pending-favorite') === nftId) {
      sessionStorage.removeItem('kurio:pending-favorite')
      if (!favorites.data.includes(nftId)) mutate(true)
    }
  }, [userId, nftId, favorites.isSuccess, favorites.data, mutate])
  const isFavorite = favorites.data?.includes(nftId) ?? false
  function toggle() {
    if (!userId) {
      sessionStorage.setItem('kurio:pending-favorite', nftId)
      void router.navigate({ to: '/entrar' })
      return
    }
    mutation.mutate(!isFavorite)
  }
  return <div className="favorite"><button type="button" className="favorite-button" aria-label={isFavorite ? 'Remover dos favoritos' : 'Adicionar aos favoritos'} aria-pressed={isFavorite} disabled={session.isPending || session.isError || (!!userId && (favorites.isPending || favorites.isError)) || mutation.isPending} onClick={toggle}><Heart size={18} fill={isFavorite ? 'currentColor' : 'none'} /><span>{isFavorite ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}</span></button>{mutation.isError && <p role="alert">Não foi possível atualizar os favoritos. Tente novamente.</p>}{favorites.isError && <p role="alert">Não foi possível carregar os favoritos. <button onClick={() => favorites.refetch()}>Tentar novamente</button></p>}</div>
}

function CartPage() {
  const [couponInput, setCouponInput] = React.useState('')
  const [coupon, setCoupon] = React.useState('')
  const { cart, cartKey } = useCart()
  const quote = useQuery({
    queryKey: ['quote', cartKey[1], cart.data?.items, coupon],
    queryFn: ({ signal }) => getQuote(coupon, signal),
    enabled: !!cart.data?.items.length,
  })
  const applyCoupon = useMutation({
    mutationFn: (code: string) => getQuote(code, new AbortController().signal),
    onSuccess: result => { setCoupon(result.coupon ?? ''); setCouponInput(result.coupon ?? '') },
  })
  const change = useMutation({
    mutationFn: ({ id, editionId, quantity }: { id: string; editionId: string; quantity: number }) => quantity === 0 ? removeCartItem(id, editionId) : setCartItem(id, quantity, editionId),
    onSuccess: data => queryClient.setQueryData(cartKey, data),
  })
  return <main className="shell detail cart-page">
    <div className="cart-heading"><Link className="cart-back" to="/" search={{ q: '', collection: '', network: '', sort: 'recent', page: 1 }} aria-label="Voltar ao catálogo"><ChevronLeft size={20} /></Link><div><p className="cart-breadcrumb">Início / Mercado / Carrinho</p><h1>Carrinho de NFTs</h1></div></div>
    {cart.isPending ? <div className="skeleton" aria-label="Carregando carrinho" /> : cart.isError ? <div role="alert"><p>Não foi possível carregar o carrinho.</p><button onClick={() => cart.refetch()}>Tentar novamente</button></div> : cart.data.items.length === 0 ? <p>Seu carrinho está vazio. <Link to="/" search={{ q: '', collection: '', network: '', sort: 'recent', page: 1 }}>Explorar NFTs</Link></p> : <>
      <div className="cart-layout"><div className="cart-items-column">
        <div className="cart-column-headings" aria-hidden="true"><span>NFTs</span><span>Preço</span><span>Edições</span><span>Total</span><span /></div>
        <div className="cart-items">{cart.data.items.map(({ nft, editionId, quantity }) => <article className="cart-item" key={`${nft.id}:${editionId}`} aria-label={`${nft.name}, edição ${nft.editions.find(item => item.id === editionId)?.label ?? editionId}`}>
          <div className="cart-item-product"><img src={nft.image} alt="" /><div className="cart-item-info"><Link to="/nft/$nftId" params={{ nftId: nft.id }}><strong>{nft.name}</strong></Link><p className="cart-token">ID do token: #{(nft.name.match(/#(\d+)/)?.[1] ?? nft.id).padStart(4, '0')}</p><p className="cart-edition">Edição: {nft.editions.find(item => item.id === editionId)?.label ?? editionId}</p></div></div>
          <span className="cart-unit-price">{nft.price} ETH</span>
          <div className="quantity"><button aria-label={`Diminuir quantidade de ${nft.name}`} disabled={change.isPending || quantity <= 1} onClick={() => change.mutate({ id: nft.id, editionId, quantity: quantity - 1 })}>−</button><span aria-label={`Quantidade de ${nft.name}`}>{quantity}</span><button aria-label={`Aumentar quantidade de ${nft.name}`} disabled={change.isPending || quantity >= (nft.editions.find(item => item.id === editionId)?.available ?? 0)} onClick={() => change.mutate({ id: nft.id, editionId, quantity: quantity + 1 })}>+</button></div>
          <strong className="price cart-line-total">{formatEth(parseEth(nft.price) * BigInt(quantity))} ETH</strong><button className="cart-remove" aria-label="Remover" title={`Remover ${nft.name}`} disabled={change.isPending} onClick={() => change.mutate({ id: nft.id, editionId, quantity: 0 })}><Trash2 size={20} aria-hidden="true" /></button>
        </article>)}{change.isError && <p role="alert">Não foi possível atualizar o carrinho. Tente novamente.</p>}</div>
      </div><aside className="cart-summary"><h2>Resumo da carteira</h2><form className="coupon" onSubmit={event => { event.preventDefault(); applyCoupon.mutate(couponInput) }}><label htmlFor="coupon">Código promocional</label><div><input id="coupon" value={couponInput} onChange={event => setCouponInput(event.target.value)} placeholder="Digite o código promocional..." required /><button type="submit" disabled={applyCoupon.isPending}>Aplicar</button></div></form>{applyCoupon.isError && <p role="alert">{axios.isAxiosError(applyCoupon.error) ? applyCoupon.error.response?.data?.message ?? 'Não foi possível validar o cupom.' : 'Não foi possível validar o cupom.'}</p>}{coupon && <p role="status">Cupom {coupon} aplicado. <button className="text-button" onClick={() => { setCoupon(''); setCouponInput(''); applyCoupon.reset() }}>Remover cupom</button></p>}{quote.isPending ? <div className="quote-skeleton skeleton" aria-label="Calculando resumo" /> : quote.isError ? <div role="alert"><p>Não foi possível calcular o resumo.</p><button onClick={() => quote.refetch()}>Tentar novamente</button></div> : <dl className="quote"><div><dt>Subtotal</dt><dd>{quote.data.subtotal} ETH</dd></div><div><dt>Desconto do lançamento</dt><dd>− {quote.data.discount} ETH</dd></div><div><dt>Taxa de rede</dt><dd>{quote.data.networkFee} ETH</dd></div><div><dt>Total</dt><dd>{quote.data.total} ETH</dd></div></dl>}<Link className="button cart-checkout" to="/pagamento" onClick={() => sessionStorage.setItem('kurio:checkout-coupon', coupon)}>Conectar e finalizar</Link><Link className="cart-continue" to="/" search={{ q: '', collection: '', network: '', sort: 'recent', page: 1 }}>Continuar explorando</Link></aside></div>
      <CartRecommendations excludedIds={cart.data.items.map(item => item.nft.id)} />
    </>}
  </main>
}

function CartRecommendations({ excludedIds }: { excludedIds: string[] }) {
  const search: CatalogSearch = { q: '', collection: '', network: '', sort: 'recent', page: 1 }
  const query = useQuery({ queryKey: ['nfts', search], queryFn: ({ signal }) => getCatalog(search, signal) })
  if (query.isPending || query.isError) return null
  const items = query.data.items.filter(nft => !excludedIds.includes(nft.id)).slice(0, 5)
  if (!items.length) return null
  return <section className="cart-recommendations"><h2>Colecionadores também viram</h2><div className="nft-related-grid">{items.map(nft => <NftCard key={nft.id} nft={nft} />)}</div></section>

}

async function start() {
  if (import.meta.env.VITE_ENABLE_MOCKS !== 'false') {
    const { worker } = await import('./mocks/browser')
    await worker.start({ onUnhandledRequest: 'bypass', quiet: import.meta.env.PROD })
  }
  ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><QueryClientProvider client={queryClient}><RealtimeProvider><RouterProvider router={router} /></RealtimeProvider></QueryClientProvider></React.StrictMode>)
}
void start()
