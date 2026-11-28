export interface Edition { id: string; label: string; available: number }
export interface Nft {
  id: string
  name: string
  price: string
  image: string
  gallery?: string[]
  collection: string
  network: string
  isNew: boolean
  trending: boolean
  available: number
  version: number
  editions: Edition[]
}

export interface CatalogResponse {
  items: Nft[]
  total: number
  page: number
  pages: number
  facets: { collections: Record<string, number>; networks: Record<string, number> }
}

export interface CartItem { nft: Nft; editionId: string; quantity: number }
export interface Cart { items: CartItem[]; subtotal: string }
export interface Quote { subtotal: string; discount: string; networkFee: string; total: string; coupon: string | null }
export interface User { id: string; name: string; email: string }
export interface Profile { name: string; username: string; email: string; ens: string; walletNickname: string; avatar: string | null }
export interface Wallet { label: string; network: 'Ethereum' | 'Polygon' | 'Solana'; address: string; type: string }
export interface Wallets { primary: Wallet | null; secondary: Wallet | null }
export interface Collector { name: string; email: string; username?: string; profileName?: string; secondaryAddress?: string; referralCode?: string; ens?: string; notes?: string }
export interface OrderInput { userId: string; items: CartItem[]; quote: Quote; walletSlot: 'primary' | 'secondary'; wallet: Wallet; collector: Collector }
export interface Order { id: string; version: number; status: 'pending' | 'confirmed' | 'declined'; transaction: string | null; createdAt: string; items: CartItem[]; quote: Quote; wallet: Wallet; collector: Collector }
