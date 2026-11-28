import React from 'react'
import axios from 'axios'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { changePassword, getProfile, getWallets, updateProfile, updateWallet } from './api'
import type { Profile, Wallet } from './types'

function errorMessage(error: unknown): string {
  return axios.isAxiosError(error) && typeof error.response?.data?.message === 'string' ? error.response.data.message : 'Não foi possível salvar. Tente novamente.'
}

export function ProfilePage({ userId }: { userId: string }) {
  const client = useQueryClient()
  const query = useQuery({ queryKey: ['profile', userId], queryFn: ({ signal }) => getProfile(signal), retry: false })
  if (query.isPending) return <div className="skeleton" aria-label="Carregando perfil" />
  if (query.isError) return <div role="alert">Não foi possível carregar o perfil. <button onClick={() => query.refetch()}>Tentar novamente</button></div>
  return <ProfileForm key={userId} userId={userId} initial={query.data} onSave={data => client.setQueryData(['profile', userId], data)} />
}

function ProfileForm({ userId, initial, onSave }: { userId: string; initial: Profile; onSave: (data: Profile) => void }) {
  const [avatar, setAvatar] = React.useState(initial.avatar)
  const avatarInput = React.useRef<HTMLInputElement>(null)
  const [avatarError, setAvatarError] = React.useState('')
  const [passwordError, setPasswordError] = React.useState('')
  const profile = useMutation({ mutationFn: (value: Profile) => updateProfile(userId, value), onSuccess: onSave })
  const password = useMutation({ mutationFn: (value: { current: string; next: string }) => changePassword(userId, value.current, value.next) })
  function submitProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    profile.mutate({ name: String(form.get('name')), username: String(form.get('username')), email: String(form.get('email')), ens: String(form.get('ens')), walletNickname: String(form.get('walletNickname')), avatar })
  }
  function selectAvatar(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 250 * 1024) { setAvatarError('Use PNG, JPEG ou WebP de até 250 KB.'); event.target.value = ''; return }
    setAvatarError('')
    const reader = new FileReader()
    reader.onload = () => { if (typeof reader.result === 'string') setAvatar(reader.result) }
    reader.onerror = () => setAvatarError('Não foi possível ler o arquivo.')
    reader.readAsDataURL(file)
  }
  function submitPassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    const next = String(form.get('newPassword'))
    if (next !== form.get('confirmPassword')) { setPasswordError('As novas senhas não coincidem.'); return }
    setPasswordError('')
    password.mutate({ current: String(form.get('currentPassword')), next }, { onSuccess: () => formElement.reset() })
  }
  return <div><h1>Perfil do colecionador</h1><form className="account-form" onSubmit={submitProfile}>
    <label>Nome de exibição<input name="name" defaultValue={initial.name} minLength={2} required /></label>
    <label>Nome de usuário<input name="username" defaultValue={initial.username} minLength={2} required /></label>
    <label>E-mail de contato<input name="email" type="email" defaultValue={initial.email} required /></label>
    <label>Nome ENS<input name="ens" defaultValue={initial.ens} placeholder="nome.eth" /></label>
    <label>Apelido da carteira<input name="walletNickname" defaultValue={initial.walletNickname} /></label>
    <div className="avatar-field"><span>Avatar</span><div className="avatar-editor"><div className="avatar-preview">{avatar ? <img className="avatar-photo" src={avatar} alt="Avatar selecionado" /> : <img className="avatar-placeholder" src="/assets/icons/avatar-empty.svg" alt="" />}</div><label className="file-label">Alterar<input ref={avatarInput} type="file" aria-label="Alterar avatar" accept="image/png,image/jpeg,image/webp" onChange={selectAvatar} /></label><button type="button" aria-label="Remover avatar" disabled={!avatar && !avatarError} onClick={() => { setAvatar(null); setAvatarError(''); if (avatarInput.current) avatarInput.current.value = '' }}>Remover</button></div>{avatarError && <p role="alert">{avatarError}</p>}</div>
    {profile.isError && <p role="alert">{errorMessage(profile.error)}</p>}{profile.isSuccess && <p role="status">Perfil salvo.</p>}
    <button className="button" type="submit" disabled={profile.isPending || !!avatarError}>Salvar perfil</button>
  </form><h2>Alterar senha</h2><form className="account-form password-form" onSubmit={submitPassword}>
    <label>Senha atual<input name="currentPassword" type="password" autoComplete="current-password" required /></label>
    <label>Nova senha<input name="newPassword" type="password" minLength={8} autoComplete="new-password" required /></label>
    <label>Confirmar nova senha<input name="confirmPassword" type="password" minLength={8} autoComplete="new-password" required /></label>
    {(passwordError || password.isError) && <p role="alert">{passwordError || errorMessage(password.error)}</p>}{password.isSuccess && <p role="status">Senha alterada.</p>}
    <button className="button" type="submit" disabled={password.isPending}>Alterar senha</button>
  </form></div>
}

export function WalletsPage({ userId }: { userId: string }) {
  const client = useQueryClient()
  const query = useQuery({ queryKey: ['wallets', userId], queryFn: ({ signal }) => getWallets(signal), retry: false })
  if (query.isPending) return <div className="skeleton" aria-label="Carregando carteiras" />
  if (query.isError) return <div role="alert">Não foi possível carregar as carteiras. <button onClick={() => query.refetch()}>Tentar novamente</button></div>
  return <div><h1>Carteiras</h1><p>Estas carteiras estarão disponíveis no pagamento simulado.</p>{(['primary', 'secondary'] as const).map(slot => <WalletForm key={slot} userId={userId} slot={slot} initial={query.data[slot]} onSave={data => client.setQueryData(['wallets', userId], data)} />)}</div>
}

function WalletForm({ userId, slot, initial, onSave }: { userId: string; slot: 'primary' | 'secondary'; initial: Wallet | null; onSave: (data: import('./types').Wallets) => void }) {
  const mutation = useMutation({ mutationFn: (wallet: Wallet) => updateWallet(userId, slot, wallet), onSuccess: onSave })
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    mutation.mutate({ label: String(form.get('label')), network: String(form.get('network')) as Wallet['network'], address: String(form.get('address')).trim(), type: String(form.get('type')) })
  }
  return <section className="wallet-section" aria-labelledby={`wallet-${slot}`}><h2 id={`wallet-${slot}`}>Carteira {slot === 'primary' ? 'principal' : 'secundária'}</h2><form className="account-form" onSubmit={submit}>
    <label>Apelido da carteira<input name="label" defaultValue={initial?.label ?? ''} minLength={2} required /></label>
    <label>Rede<select name="network" defaultValue={initial?.network ?? ''} required><option value="">Selecione uma rede</option><option>Ethereum</option><option>Polygon</option><option>Solana</option></select></label>
    <label>Endereço da carteira<input name="address" defaultValue={initial?.address ?? ''} required /></label>
    <label>Tipo de carteira<select name="type" defaultValue={initial?.type ?? ''} required><option value="">Selecione uma carteira</option><option>MetaMask</option><option>WalletConnect</option><option>Coinbase</option><option>Outra</option></select></label>
    {mutation.isError && <p role="alert">{errorMessage(mutation.error)}</p>}{mutation.isSuccess && <p role="status">Carteira salva.</p>}
    <button className="button" type="submit" disabled={mutation.isPending}>Salvar carteira {slot === 'primary' ? 'principal' : 'secundária'}</button>
  </form></section>
}
