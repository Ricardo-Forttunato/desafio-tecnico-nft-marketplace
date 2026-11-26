export interface Nft {
  id: string
  name: string
  price: string
  image: string
  collection: string
  network: string
  available: number
}

export interface CatalogResponse {
  items: Nft[]
  total: number
  page: number
  pages: number
}

export interface CartItem { nft: Nft; quantity: number }
export interface Cart { items: CartItem[]; subtotal: string }
export interface Quote { subtotal: string; discount: string; networkFee: string; total: string; coupon: string | null }
export interface User { id: string; name: string; email: string }
export interface Profile { name: string; username: string; email: string; ens: string; walletNickname: string; avatar: string | null }
export interface Wallet { label: string; network: 'Ethereum' | 'Polygon' | 'Solana'; address: string; type: string }
export interface Wallets { primary: Wallet | null; secondary: Wallet | null }
