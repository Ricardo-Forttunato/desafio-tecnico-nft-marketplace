import { ws } from 'msw'
import { toSocketIo } from '@mswjs/socket.io-binding'
import { currentUserId } from './auth'

export interface MockEvent { id: string; resourceId: string; version: number; userId?: string }
const endpoint = `${location.origin.replace(/^http/, 'ws')}/`
const socket = ws.link(endpoint)
const clients = new Map<string, { userId: string | null; emit: (name: string, event: MockEvent) => void; close: () => void }>()

export const socketHandler = socket.addEventListener('connection', connection => {
  const io = toSocketIo(connection)
  const claimedUser = connection.client.url.searchParams.get('userId') || null
  const userId = claimedUser && claimedUser === currentUserId() ? claimedUser : null
  clients.set(connection.client.id, {
    userId,
    emit: (name, event) => io.client.emit(name, event),
    close: () => connection.client.close(1012, 'Simulated interruption'),
  })
  connection.client.addEventListener('close', () => clients.delete(connection.client.id))
})

export function broadcast(name: 'nft.updated' | 'order.updated', event: MockEvent) {
  for (const client of clients.values()) {
    if (name === 'nft.updated' || (client.userId && client.userId === event.userId && currentUserId() === client.userId)) client.emit(name, event)
  }
}
export function interruptSockets() { for (const client of clients.values()) client.close() }
