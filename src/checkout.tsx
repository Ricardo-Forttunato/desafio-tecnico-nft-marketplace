import React from 'react'
import axios from 'axios'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { connectWallet, createOrder, getCart, getOrder, getPendingOrder, getProfile, getQuote, getWallets } from './api'
import type { Collector, Order, OrderInput } from './types'
import { useRealtime } from './realtime'
import { Button } from './components/ui/button'
import { formatEth, parseEth } from './money'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './components/ui/dialog'

function subscribeMobile(callback: () => void) { const media = window.matchMedia('(max-width: 800px)'); media.addEventListener('change', callback); return () => media.removeEventListener('change', callback) }
function mobileViewport() { return window.matchMedia('(max-width: 800px)').matches }

type Attempt = { key: string; input: OrderInput }
type CheckoutDraft = Collector & { slot: 'primary' | 'secondary' }
type CollectorErrors = { name?: string; email?: string }
function validateCollector(name: string, email: string): CollectorErrors {
  return {
    ...(name.trim().length < 2 ? { name: 'Informe um nome com pelo menos 2 caracteres.' } : {}),
    ...(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ? { email: 'Informe um e-mail válido.' } : {}),
  }
}
const attemptKey = (id: string) => `kurio:checkout-attempt:${id}`
const draftKey = (id: string) => `kurio:checkout-draft:${id}`
function readAttempt(id: string): Attempt | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(attemptKey(id)) ?? 'null') as Attempt | null
    return value && value.input?.userId === id && typeof value.key === 'string' ? value : null
  } catch { return null }
}
function readDraft(id: string): CheckoutDraft | null {
  try {
    const draft = JSON.parse(sessionStorage.getItem(draftKey(id)) ?? 'null') as CheckoutDraft | null
    return draft && typeof draft.name === 'string' && typeof draft.email === 'string' && (draft.slot === 'primary' || draft.slot === 'secondary') ? draft : null
  } catch { return null }
}
function message(error: unknown) { return axios.isAxiosError(error) && typeof error.response?.data?.message === 'string' ? error.response.data.message : 'Não foi possível concluir. Você pode recuperar esta tentativa sem criar outra compra.' }

export function CheckoutPage({ userId, openOrder }: { userId: string; openOrder: (id: string) => void }) {
  const isMobile = React.useSyncExternalStore(subscribeMobile, mobileViewport, () => false)
  const [mobileReviewOpen, setMobileReviewOpen] = React.useState(false)
  const [mobileEditorOpen, setMobileEditorOpen] = React.useState(false)
  const [collectorErrors, setCollectorErrors] = React.useState<CollectorErrors>({})
  const client = useQueryClient()
  const realtime = useRealtime()
  const [draft, setDraft] = React.useState(() => readDraft(userId))
  const formRef = React.useRef<HTMLFormElement>(null)
  const [attempt, setAttempt] = React.useState(() => readAttempt(userId))
  const [slot, setSlot] = React.useState<'primary' | 'secondary'>(() => readDraft(userId)?.slot ?? 'primary')
  const [connected, setConnected] = React.useState(false)
  const [collector, setCollector] = React.useState<Collector | null>(null)
  const [reviewFingerprint, setReviewFingerprint] = React.useState('')
  const [coupon] = React.useState(() => sessionStorage.getItem('kurio:checkout-coupon') ?? '')
  const connection = useMutation({ mutationFn: () => connectWallet(userId, slot), onSuccess: () => setConnected(true) })
  const cart = useQuery({ queryKey: ['cart', userId], queryFn: ({ signal }) => getCart(signal) })
  const wallets = useQuery({ queryKey: ['wallets', userId], queryFn: ({ signal }) => getWallets(signal) })
  const profile = useQuery({ queryKey: ['profile', userId], queryFn: ({ signal }) => getProfile(signal) })
  const pending = useQuery({ queryKey: ['pending-order', userId], queryFn: ({ signal }) => getPendingOrder(signal), staleTime: 0 })
  const quote = useQuery({ queryKey: ['quote', userId, cart.data?.items, coupon], queryFn: ({ signal }) => getQuote(coupon, signal), enabled: !!cart.data?.items.length })
  const order = useMutation({
    mutationFn: (value: Attempt) => createOrder(value.key, value.input),
    onSuccess: (result: Order) => {
      sessionStorage.removeItem(attemptKey(userId))
      sessionStorage.removeItem(draftKey(userId))
      setAttempt(null)
      void client.invalidateQueries({ queryKey: ['cart', userId] })
      void client.invalidateQueries({ queryKey: ['pending-order', userId] })
      openOrder(result.id)
    },
    onError: error => {
      if (axios.isAxiosError(error) && error.response && [400, 409, 422].includes(error.response.status)) {
        sessionStorage.removeItem(attemptKey(userId))
        setAttempt(null)
        setCollector(null)
        setMobileReviewOpen(false)
        void client.invalidateQueries({ queryKey: ['cart', userId] })
        void client.invalidateQueries({ queryKey: ['quote', userId] })
        void client.invalidateQueries({ queryKey: ['pending-order', userId] })
      }
    },
  })
  if (cart.isPending || wallets.isPending || profile.isPending || pending.isPending) return <main className="shell detail"><div className="skeleton" aria-label="Carregando pagamento" /></main>
  if (cart.isError || wallets.isError || profile.isError || pending.isError) return <main className="shell detail"><h1>Pagamento</h1><p role="alert">Não foi possível carregar os dados.</p><button onClick={() => { void cart.refetch(); void wallets.refetch(); void profile.refetch(); void pending.refetch() }}>Tentar novamente</button></main>
  const profileData = profile.data
  const cartData = cart.data
  const unavailable = cart.data.items.some(item => item.quantity > (item.nft.editions.find(edition => edition.id === item.editionId)?.available ?? 0))
  function saveDraft(nextSlot = slot) {
    if (!formRef.current) {
      const value: CheckoutDraft = { ...(draft ?? { name: profileData.name, email: profileData.email }), slot: nextSlot }
      sessionStorage.setItem(draftKey(userId), JSON.stringify(value))
      setDraft(value)
      return
    }
    const form = new FormData(formRef.current)
    const value: CheckoutDraft = { name: String(form.get('name') ?? ''), email: String(form.get('email') ?? ''), username: String(form.get('username') ?? ''), profileName: String(form.get('profileName') ?? ''), secondaryAddress: String(form.get('secondaryAddress') ?? ''), referralCode: String(form.get('referralCode') ?? ''), ens: String(form.get('ens') ?? ''), notes: String(form.get('notes') ?? ''), slot: nextSlot }
    sessionStorage.setItem(draftKey(userId), JSON.stringify(value))
    setDraft(value)
  }
  function review(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!quote.data || !wallets.data?.[slot]) return
    const form = new FormData(event.currentTarget)
    const errors = validateCollector(String(form.get('name') ?? ''), String(form.get('email') ?? ''))
    setCollectorErrors(errors)
    if (Object.keys(errors).length) return
    setCollector({ name: String(form.get('name')).trim(), email: String(form.get('email')).trim(), username: String(form.get('username') ?? '').trim(), profileName: String(form.get('profileName') ?? '').trim(), secondaryAddress: String(form.get('secondaryAddress') ?? '').trim(), referralCode: String(form.get('referralCode') ?? '').trim(), ens: String(form.get('ens') ?? '').trim(), notes: String(form.get('notes') ?? '').trim() })
    setReviewFingerprint(JSON.stringify({ items: cart.data?.items, quote: quote.data, wallet: wallets.data[slot] }))
  }
  const reviewChanged = !!collector && reviewFingerprint !== JSON.stringify({ items: cart.data.items, quote: quote.data, wallet: wallets.data[slot] })
  function selectWallet(selected: 'primary' | 'secondary') {
    if (selected === slot) return
    saveDraft(selected)
    setSlot(selected)
    setConnected(false)
    setCollector(null)
    connection.reset()
  }
  function confirm() {
    if (!collector || !quote.data || !cart.data || !wallets.data?.[slot] || !connected || attempt || pending.data || reviewChanged || unavailable || realtime.synchronizing || !realtime.connected) return
    const value: Attempt = { key: crypto.randomUUID(), input: { userId, items: cart.data.items, quote: quote.data, walletSlot: slot, wallet: wallets.data[slot], collector } }
    sessionStorage.setItem(attemptKey(userId), JSON.stringify(value))
    setAttempt(value)
    order.mutate(value)
  }
  async function beginMobileReview() {
    if (!quote.data || !wallets.data?.[slot] || unavailable || realtime.synchronizing || !realtime.connected) return
    const value: Collector = { name: (draft?.name ?? profileData.name).trim(), email: (draft?.email ?? profileData.email).trim(), username: draft?.username ?? profileData.username, profileName: draft?.profileName ?? profileData.walletNickname, ens: draft?.ens ?? profileData.ens, secondaryAddress: draft?.secondaryAddress ?? '', referralCode: draft?.referralCode ?? '', notes: draft?.notes ?? '' }
    const errors = validateCollector(value.name, value.email)
    setCollectorErrors(errors)
    if (Object.keys(errors).length) { setMobileEditorOpen(true); return }
    if (!connected) { try { await connection.mutateAsync() } catch { return } }
    setCollector(value)
    setReviewFingerprint(JSON.stringify({ items: cartData.items, quote: quote.data, wallet: wallets.data[slot] }))
    setMobileReviewOpen(true)
  }
  if (isMobile && !attempt && !pending.data && cart.data.items.length) {
    const selectedWallet = wallets.data[slot]
    const types = ['WalletConnect', 'MetaMask', 'Coinbase', ...(selectedWallet && !['WalletConnect', 'MetaMask', 'Coinbase'].includes(selectedWallet.type) ? [selectedWallet.type] : [])]
    return <main className="shell detail checkout-page checkout-mobile-page"><div className="checkout-heading"><a className="checkout-back" href="/carrinho" aria-label="Voltar ao carrinho">‹</a><h1 aria-label="Pagamento">Pagamento com carteira</h1></div>
      <section className="mobile-wallet-section" aria-labelledby="mobile-wallet-title"><div className="checkout-wallet-heading"><h2 id="mobile-wallet-title">{connected ? 'Carteira conectada' : 'Carteira selecionada'}</h2><a href="/carteiras">Trocar carteira</a></div>
        {!wallets.data.primary && !wallets.data.secondary ? <p>Cadastre uma carteira para continuar. <a href="/carteiras">Cadastrar carteira</a></p> : <fieldset className="mobile-wallet-list"><legend className="sr-only">Selecionar carteira cadastrada</legend>{(['primary', 'secondary'] as const).map(key => { const wallet = wallets.data[key]; return wallet && <label key={key} className="mobile-wallet-entry"><input type="radio" name="mobileWallet" checked={slot === key} disabled={connection.isPending} onChange={() => selectWallet(key)} /><span><strong>{wallet.label}</strong><span className="mobile-wallet-address" title={wallet.address}>{wallet.address.length > 18 ? `${wallet.address.slice(0, 8)}…${wallet.address.slice(-4)}` : wallet.address}</span><span>Rede {wallet.network}</span></span></label> })}</fieldset>}
      </section>
      <section className="mobile-provider-section" aria-labelledby="mobile-provider-title"><h2 id="mobile-provider-title">Carteira e rede</h2><fieldset><legend className="sr-only">Tipo de carteira cadastrada</legend>{types.map(type => { const key = (['primary', 'secondary'] as const).find(candidate => wallets.data[candidate]?.type === type); return <label key={type} className="mobile-provider-entry"><span className="mobile-provider-icon" aria-hidden="true">{type === 'WalletConnect' ? 'W' : type === 'MetaMask' ? 'M' : '◉'}</span><span>{type === 'Coinbase' ? 'Coinbase Wallet' : type}</span><input type="radio" name="mobileProvider" checked={selectedWallet?.type === type} disabled={!key || connection.isPending} onChange={() => { if (key) selectWallet(key) }} /><span className="sr-only">{!key ? ' — cadastre uma carteira deste tipo para selecionar' : ''}</span></label> })}</fieldset></section>
      {unavailable && <p role="alert">A quantidade solicitada excede a disponibilidade. Ajuste o carrinho antes de continuar.</p>}{quote.isPending ? <div className="skeleton quote-skeleton" aria-label="Calculando resumo" /> : quote.isError ? <p role="alert">Não foi possível calcular a cotação. Volte ao carrinho e revise o cupom.</p> : <p className="mobile-payment-total">Total: <strong>{quote.data.total} ETH</strong></p>}
      {connection.isError && <p role="alert">{message(connection.error)}</p>}{order.isError && <p role="alert">{message(order.error)}</p>}
      <Button className="mobile-payment-action" disabled={!selectedWallet || !quote.data || quote.isFetching || connection.isPending || unavailable || realtime.synchronizing || !realtime.connected} onClick={() => void beginMobileReview()}>{connection.isPending ? 'Conectando…' : 'Confirmar compra'}</Button>
      <Dialog open={mobileReviewOpen} onOpenChange={setMobileReviewOpen}><DialogContent className="mobile-review-dialog" closeLabel="Fechar revisão"><DialogTitle>Revise seu pedido</DialogTitle><DialogDescription>Confira os dados antes de confirmar a compra.</DialogDescription>{unavailable && <p role="alert">A quantidade solicitada excede a disponibilidade. Ajuste o carrinho antes de continuar.</p>}{reviewChanged && <p role="alert">Os dados mudaram. Feche e revise a compra novamente.</p>}<p>{collector?.name} · {collector?.email}</p><p>{selectedWallet?.label} · {selectedWallet?.network}</p><ul>{cart.data.items.map(item => <li key={`${item.nft.id}:${item.editionId}`}>{item.nft.name} × {item.quantity} · Edição {item.nft.editions.find(edition => edition.id === item.editionId)?.label}</li>)}</ul>{quote.data && <dl className="quote"><div><dt>Subtotal</dt><dd>{quote.data.subtotal} ETH</dd></div><div><dt>Desconto</dt><dd>− {quote.data.discount} ETH</dd></div><div><dt>Taxa de rede</dt><dd>{quote.data.networkFee} ETH</dd></div><div><dt>Total</dt><dd>{quote.data.total} ETH</dd></div></dl>}<button type="button" className="text-button" onClick={() => { setMobileReviewOpen(false); setMobileEditorOpen(true) }}>Editar dados do colecionador</button><Button disabled={!connected || !quote.data || quote.isFetching || order.isPending || reviewChanged || unavailable || realtime.synchronizing || !realtime.connected} onClick={confirm}>Confirmar compra</Button></DialogContent></Dialog>
      <Dialog open={mobileEditorOpen} onOpenChange={setMobileEditorOpen}><DialogContent className="mobile-review-dialog" closeLabel="Fechar dados"><DialogTitle>Dados do colecionador</DialogTitle><DialogDescription>Estes dados serão usados para revisar o pedido.</DialogDescription><form ref={formRef} className="account-form mobile-collector-form" noValidate onChange={() => { saveDraft(); setCollector(null); setCollectorErrors({}) }} onSubmit={event => { event.preventDefault(); const form = new FormData(event.currentTarget); const errors = validateCollector(String(form.get('name') ?? ''), String(form.get('email') ?? '')); setCollectorErrors(errors); if (Object.keys(errors).length) return; saveDraft(); setMobileEditorOpen(false) }}><label>Nome de exibição<input name="name" aria-label="Nome de exibição" defaultValue={draft?.name ?? profile.data.name} minLength={2} required aria-invalid={!!collectorErrors.name} aria-describedby={collectorErrors.name ? "collector-name-error" : undefined} />{collectorErrors.name && <span id="collector-name-error" role="alert">{collectorErrors.name}</span>}</label><label>Nome de usuário<input name="username" defaultValue={draft?.username ?? profile.data.username} maxLength={200} /></label><label>Nome do perfil<input name="profileName" defaultValue={draft?.profileName ?? profile.data.walletNickname} maxLength={200} /></label><label>ENS ou carteira secundária<input name="secondaryAddress" defaultValue={draft?.secondaryAddress ?? ''} maxLength={200} /></label><label>Código de indicação<input name="referralCode" defaultValue={draft?.referralCode ?? ''} maxLength={200} /></label><label>E-mail<input name="email" aria-label="E-mail" type="email" defaultValue={draft?.email ?? profile.data.email} required aria-invalid={!!collectorErrors.email} aria-describedby={collectorErrors.email ? "collector-email-error" : undefined} />{collectorErrors.email && <span id="collector-email-error" role="alert">{collectorErrors.email}</span>}</label><label>Nome ENS<input name="ens" defaultValue={draft?.ens ?? profile.data.ens} maxLength={200} /></label><label>Observação do colecionador (opcional)<textarea name="notes" defaultValue={draft?.notes ?? ''} maxLength={1000} rows={3} /></label><Button type="submit">Salvar dados</Button></form></DialogContent></Dialog>
    </main>
  }
  return <main className="shell detail checkout-page"><p className="detail-breadcrumb"><a href="/">Início</a> / Mercado / Pagamento</p><div className="checkout-heading"><a className="checkout-back" href="/carrinho" aria-label="Voltar ao carrinho">‹</a><h1 aria-label="Pagamento"><span className="checkout-desktop-title">Pagamento</span><span className="checkout-mobile-title">Pagamento com carteira</span></h1></div>
    {attempt ? <section className="cart-summary"><h2>Recuperar tentativa</h2><p>Existe uma tentativa de compra em andamento. Recupere o resultado usando a mesma identificação.</p><button className="button" disabled={order.isPending} onClick={() => order.mutate(attempt)}>{order.isPending ? 'Consultando…' : 'Recuperar pedido'}</button>{order.isError && <p role="alert">{message(order.error)}</p>}</section> : pending.data ? <section className="cart-summary"><h2>Pedido em andamento</h2><p>Acompanhe o resultado antes de iniciar outra compra.</p><button className="button" onClick={() => { if (pending.data) openOrder(pending.data.id) }}>Acompanhar pedido</button></section> : !cart.data.items.length ? <p>Seu carrinho está vazio. <a href="/">Explorar NFTs</a></p> :
    <div className="cart-layout"><div><section className="checkout-mobile-wallets" aria-labelledby="checkout-wallet-heading"><div className="checkout-wallet-heading"><h2 id="checkout-wallet-heading">Carteira cadastrada</h2><a href="/carteiras">Gerenciar carteiras</a></div>{!wallets.data.primary && !wallets.data.secondary ? <p>Cadastre uma carteira para continuar.</p> : <fieldset><legend className="sr-only">Selecionar carteira cadastrada</legend>{(['primary', 'secondary'] as const).map(key => { const wallet = wallets.data[key]; return wallet && <label className="checkout-wallet-card" key={key}><input type="radio" name="mobileWallet" checked={slot === key} onChange={() => selectWallet(key)} /><span><strong>{wallet.label}</strong><span className="checkout-wallet-card-address">{wallet.address}</span><span>Rede {wallet.network} · {wallet.type}</span></span></label> })}</fieldset>}{quote.data && <p className="checkout-mobile-total">Total: <strong>{quote.data.total} ETH</strong></p>}</section><h2>Perfil do colecionador</h2><form ref={formRef} className="account-form" noValidate onSubmit={review} onChange={() => { saveDraft(); setCollector(null); setCollectorErrors({}) }}><label>Nome de exibição<input name="name" aria-label="Nome de exibição" defaultValue={draft?.name ?? profile.data.name} minLength={2} required aria-invalid={!!collectorErrors.name} aria-describedby={collectorErrors.name ? "collector-name-error" : undefined} />{collectorErrors.name && <span id="collector-name-error" role="alert">{collectorErrors.name}</span>}</label><label>Nome de usuário<input name="username" defaultValue={draft?.username ?? profile.data.username} maxLength={200} /></label><label>Rede da carteira<input value={wallets.data[slot]?.network ?? ''} readOnly /></label><label>Nome do perfil<input name="profileName" defaultValue={draft?.profileName ?? profile.data.walletNickname} maxLength={200} /></label><label>Endereço da carteira<input value={wallets.data[slot]?.address ?? ''} readOnly /></label><label>ENS ou carteira secundária<input name="secondaryAddress" defaultValue={draft?.secondaryAddress ?? ''} maxLength={200} /></label><label>Tipo de carteira<input value={wallets.data[slot]?.type ?? ''} readOnly /></label><label>Código de indicação<input name="referralCode" defaultValue={draft?.referralCode ?? ''} maxLength={200} /></label><label>E-mail<input name="email" aria-label="E-mail" type="email" defaultValue={draft?.email ?? profile.data.email} required aria-invalid={!!collectorErrors.email} aria-describedby={collectorErrors.email ? "collector-email-error" : undefined} />{collectorErrors.email && <span id="collector-email-error" role="alert">{collectorErrors.email}</span>}</label><label>Nome ENS<input name="ens" defaultValue={draft?.ens ?? profile.data.ens} maxLength={200} /></label><label className="checkout-notes">Observação do colecionador (opcional)<textarea name="notes" defaultValue={draft?.notes ?? ''} maxLength={1000} rows={5} /></label><Button type="submit" disabled={!connected || !quote.data || quote.isFetching || !wallets.data[slot] || unavailable || realtime.synchronizing || !realtime.connected}>Revisar compra</Button></form></div>
    <aside className="cart-summary checkout-summary"><h2>Seus NFTs</h2><div className="checkout-summary-headings"><strong>NFTs</strong><strong>Subtotal</strong></div>{unavailable && <p role="alert">A quantidade solicitada excede a disponibilidade. Ajuste o carrinho antes de continuar.</p>}{cart.data.items.map(item => <article className="checkout-item" key={`${item.nft.id}:${item.editionId ?? '1-50'}`}><img src={item.nft.image} alt="" /><div><strong>{item.nft.name}</strong><p>Edição {item.nft.editions?.find(edition => edition.id === item.editionId)?.label ?? '1/50'} · {item.quantity} × {item.nft.price} ETH</p></div><strong className="price">{formatEth(parseEth(item.nft.price) * BigInt(item.quantity))} ETH</strong></article>)}<p className="checkout-promo">Tem um código promocional? <a href="/carrinho">Aplique aqui</a></p>{quote.isPending ? <div className="skeleton quote-skeleton" aria-label="Calculando resumo" /> : quote.isError ? <p role="alert">Não foi possível calcular a cotação. Volte ao carrinho e revise o cupom.</p> : <dl className="quote"><div><dt>Subtotal</dt><dd>{quote.data.subtotal} ETH</dd></div><div><dt>Desconto do lançamento</dt><dd>− {quote.data.discount} ETH</dd></div><div><dt>Taxa de rede <small>Taxa estimada</small></dt><dd>{quote.data.networkFee} ETH</dd></div><div><dt>Total</dt><dd>{quote.data.total} ETH</dd></div></dl>}<section className="checkout-wallet-controls"><h2>Carteira e rede</h2>{(wallets.data.primary || wallets.data.secondary) && <fieldset className="checkout-desktop-wallets"><legend className="sr-only">Carteiras cadastradas para pagamento</legend>{(['primary', 'secondary'] as const).map(key => { const wallet = wallets.data[key]; return wallet && <label key={key} className="checkout-desktop-wallet"><input type="radio" name="desktopWallet" checked={slot === key} onChange={() => selectWallet(key)} /><span>{wallet.type} <small>{wallet.label} · {wallet.network}</small></span></label> })}</fieldset>}{!wallets.data.primary && !wallets.data.secondary ? <p>Cadastre uma carteira para continuar. <a href="/carteiras">Cadastrar carteira</a></p> : <><label className="wallet-choice">Carteira<select value={slot} onChange={event => { selectWallet(event.target.value as 'primary' | 'secondary') }}><option value="primary" disabled={!wallets.data.primary}>{wallets.data.primary ? `Principal — ${wallets.data.primary.label}` : 'Selecione uma carteira'}</option>{wallets.data.secondary && <option value="secondary">Secundária — {wallets.data.secondary.label}</option>}</select></label>{!wallets.data[slot] && <p>Selecione uma carteira cadastrada.</p>}{wallets.data[slot] && <><label className="wallet-choice">Rede<select value={wallets.data[slot].network} onChange={event => { const selected = (['primary', 'secondary'] as const).find(key => wallets.data[key]?.network === event.target.value); if (selected) selectWallet(selected) }}>{Array.from(new Set([wallets.data.primary?.network, wallets.data.secondary?.network].filter((network): network is NonNullable<typeof network> => !!network))).map(network => <option key={network} value={network}>{network}</option>)}</select></label><p className="wallet-address">{wallets.data[slot]?.address}</p></>}<button disabled={!wallets.data[slot] || connection.isPending} onClick={() => { setCollector(null); if (connected) { setConnected(false); connection.reset() } else connection.mutate() }}>{connected ? 'Desconectar carteira' : 'Conectar carteira simulada'}</button>{connection.isError && <p role="alert">{message(connection.error)}</p>}<p role="status">{connected ? 'Carteira conectada (simulação).' : 'Carteira desconectada.'}</p></>}{collector && <section className="cart-summary"><h2>Revise seu pedido</h2>{reviewChanged && <p role="alert">Os dados mudaram. Revise a compra novamente.</p>}<p>{collector.name} · {collector.email}</p><p>{wallets.data[slot]?.label} · {wallets.data[slot]?.network}</p><Button disabled={!connected || !quote.data || quote.isFetching || order.isPending || reviewChanged || unavailable || realtime.synchronizing || !realtime.connected} onClick={confirm}>Confirmar compra</Button></section>}{order.isError && <p role="alert">{message(order.error)}</p>}</section></aside></div>}
  </main>
}

export function ReceiptPage({ userId, orderId }: { userId: string; orderId: string }) {
  const client = useQueryClient()
  const query = useQuery({ queryKey: ['order', userId, orderId], queryFn: ({ signal }) => getOrder(orderId, signal), retry: false, refetchInterval: query => query.state.data?.status === 'pending' ? 700 : false })
  React.useEffect(() => {
    if (query.data?.status === 'confirmed' || query.data?.status === 'declined') {
      void client.invalidateQueries({ queryKey: ['cart', userId] })
      void client.invalidateQueries({ queryKey: ['pending-order', userId] })
    }
  }, [client, query.data?.status, userId])
  if (query.isPending) return <main className="shell detail"><div className="skeleton" aria-label="Carregando pedido" /></main>
  if (query.isError) {
    if (axios.isAxiosError(query.error) && query.error.response?.status === 404) return <main className="shell detail"><h1>Pedido indisponível</h1><p>Não foi possível encontrar este pedido para sua conta.</p></main>
    return <main className="shell detail"><h1>Não foi possível carregar o pedido</h1><p role="alert">Verifique a conexão e tente novamente.</p><Button onClick={() => void query.refetch()}>Tentar novamente</Button></main>
  }
  const order = query.data
  return <main className="shell detail"><section className="receipt cart-summary"><h1>{order.status === 'pending' ? 'Pedido pendente' : order.status === 'confirmed' ? 'Compra confirmada' : 'Pagamento recusado'}</h1><p role="status">{order.status === 'pending' ? 'Estamos aguardando o resultado do pagamento simulado.' : order.status === 'confirmed' ? 'Seus NFTs foram registrados na simulação.' : 'O pagamento foi recusado. Seus itens continuam no carrinho.'}</p><p>Pedido: {order.id}</p>{order.transaction && <p>Transação simulada: {order.transaction}</p>}<p>Carteira: {order.wallet.label} · {order.wallet.network}</p><h2>Itens</h2>{order.items.map(item => <p key={`${item.nft.id}:${item.editionId ?? '1-50'}`}><span>{item.nft.name} × {item.quantity} · {item.nft.price} ETH cada</span><span> · Edição {item.nft.editions?.find(edition => edition.id === item.editionId)?.label ?? '1/50'}</span></p>)}<dl className="quote"><div><dt>Subtotal</dt><dd>{order.quote.subtotal} ETH</dd></div><div><dt>Desconto</dt><dd>− {order.quote.discount} ETH</dd></div><div><dt>Taxa de rede</dt><dd>{order.quote.networkFee} ETH</dd></div><div><dt>Total</dt><dd>{order.quote.total} ETH</dd></div></dl><a href="/carrinho">Voltar ao carrinho</a></section></main>
}
