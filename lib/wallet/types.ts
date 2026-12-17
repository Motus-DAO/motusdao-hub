import type { Address } from 'viem'

export type WalletProviderId = 'waap' | 'privy' | 'thirdweb' | 'external' | 'unknown'

export type WalletUser = {
  id: string
  email?: { address: string }
  phone?: { number: string }
  google?: { email: string }
  wallet?: { address: string }
}

export type WalletInfo = {
  address: Address
  walletClientType: 'waap' | 'privy' | 'thirdweb' | 'external'
  chainId: string
  connected: boolean
}

export type WalletAuthState = {
  ready: boolean
  authenticated: boolean
  user: WalletUser | null
  login: () => Promise<void>
  logout: () => Promise<void>
  /** Share email from embedded WaaP (opens Human Tech once). */
  requestSharedEmail?: () => Promise<string | null>
}

export type WalletProviderState = {
  provider: unknown | null
  isReady: boolean
}

export type WalletPasskeyState = {
  /** This device has a stored passkey ready for sign-in. */
  available: boolean
  /** The active Thirdweb wallet is an in-app wallet that can own passkeys. */
  isInApp: boolean
  /** The active Thirdweb in-app wallet can create a passkey shortcut. */
  canCreate: boolean
  /** Sign in with an existing passkey (local or platform-synced). */
  signIn: () => Promise<void>
  create: () => Promise<void>
  /** Re-read the local passkey and the server-linked profiles. */
  refresh: () => Promise<void>
}
