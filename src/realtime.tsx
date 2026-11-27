import React from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { Socket } from 'socket.io-client'
import { getSession } from './api'
import type { Cart, CatalogResponse, Nft, Order } from './types'

interface Event { id: string; resourceId: string; version: number; userId?: string }
interface Status { connected: boolean; synchronizing: boolean; notice: string }
interface InternalStatus extends Status { scope: string | null | undefined }
const Context = React.createContext<Status>({ connected: false, synchronizing: false, notice: '' })
export function useRealtime() { return React.useContext(Context) }

export function RealtimeProvider({ children }: { children: React.ReactNode }) {
  const client = useQueryClient()
  const session = useQuery({ queryKey: ['session'], queryFn: ({ signal }) => getSession(signal), retry: false, refetchInterval: query => query.state.data ? 15000 : false, refetchOnWindowFocus: 'always' })
  const userId = session.data?.id ?? null
  const [status, setStatus] = React.useState<InternalStatus>({ connected: false, synchronizing: false, notice: '', scope: undefined })
  React.useEffect(() => {
    if (!session.isSuccess) return
    let active = true
    let serial = 0
    let hasConnected = false
    const versions = new Map<string, number>()
    let socket: Socket | undefined
    let retryTimer: ReturnType<typeof setTimeout> | undefined
    let retryDelay = 1000
    async function reconcile(notice: string) {
      const current = ++serial
      if (retryTimer) { clearTimeout(retryTimer); retryTimer = undefined }
      if (active) setStatus(state => ({ ...state, synchronizing: true, notice }))
      const match = (key: readonly unknown[]) => ['nft', 'nfts', 'cart', 'quote', 'order', 'pending-order'].includes(String(key[0]))
      try {
        await client.cancelQueries({ predicate: query => match(query.queryKey) })
        await client.invalidateQueries({ predicate: query => match(query.queryKey) }, { throwOnError: true })
        if (active && serial === current && socket?.connected) { retryDelay = 1000; setStatus(state => ({ ...state, connected: true })) }
      } catch {
        if (active && serial === current) {
          setStatus(state => ({ ...state, connected: false, notice: 'Não foi possível sincronizar os dados. Tentando novamente.' }))
          if (socket?.connected) {
            retryTimer = setTimeout(() => { void reconcile('Sincronizando dados novamente.') }, retryDelay)
            retryDelay = Math.min(retryDelay * 2, 10000)
          }
        }
      } finally {
        if (active && serial === current) setStatus(state => ({ ...state, synchronizing: false }))
      }
    }
    function accept(kind: string, value: unknown): value is Event {
      if (!value || typeof value !== 'object') return false
      const event = value as Partial<Event>
      if (typeof event.id !== 'string' || typeof event.resourceId !== 'string' || !Number.isSafeInteger(event.version) || Number(event.version) < 1) return false
      if (kind === 'order' && (!userId || event.userId !== userId || client.getQueryData<{ id: string } | null>(['session'])?.id !== userId)) return false
      const key = `${kind}:${event.resourceId}`
      let knownVersion = versions.get(key) ?? 0
      if (kind === 'nft') {
        const detail = client.getQueryData<Nft>(['nft', event.resourceId])
        knownVersion = Math.max(knownVersion, detail?.version ?? 0)
        for (const [, data] of client.getQueriesData<CatalogResponse>({ queryKey: ['nfts'] })) knownVersion = Math.max(knownVersion, data?.items.find(item => item.id === event.resourceId)?.version ?? 0)
        for (const [, data] of client.getQueriesData<Cart>({ queryKey: ['cart'] })) knownVersion = Math.max(knownVersion, data?.items.find(item => item.nft.id === event.resourceId)?.nft.version ?? 0)
      }
      if (kind === 'order' && userId) knownVersion = Math.max(knownVersion, client.getQueryData<Order>(['order', userId, event.resourceId])?.version ?? 0)
      if (Number(event.version) <= knownVersion) return false
      versions.set(key, Number(event.version))
      return true
    }
    void import('socket.io-client').then(({ io }) => {
    if (!active) return
    socket = io(location.origin, { transports: ['websocket'], query: { userId: userId ?? '' }, reconnectionDelay: 500, reconnectionDelayMax: 2000 })
    socket.on('connect', () => {
      if (!active) return
      setStatus(state => ({ ...state, connected: true, scope: userId }))
      void reconcile(hasConnected ? 'Conexão restabelecida. Dados atualizados.' : '')
      hasConnected = true
    })
    socket.on('disconnect', () => { if (active) setStatus(state => ({ ...state, connected: false, notice: 'Conexão em tempo real interrompida. Tentando reconectar.' })) })
    socket.on('nft.updated', (event: unknown) => { if (active && accept('nft', event)) void reconcile('Preço ou disponibilidade de um NFT foi atualizado. Confira o carrinho.') })
    socket.on('order.updated', (event: unknown) => { if (active && accept('order', event)) void reconcile('O estado de um pedido foi atualizado.') })
    })
    return () => { active = false; if (retryTimer) clearTimeout(retryTimer); socket?.removeAllListeners(); socket?.disconnect() }
  }, [client, session.isSuccess, userId])
  const current = session.isSuccess && status.scope === userId
  return <Context.Provider value={{ ...status, connected: current && status.connected, synchronizing: !current || status.synchronizing }}>{children}</Context.Provider>
}
