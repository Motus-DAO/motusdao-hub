import { createThirdwebClient } from 'thirdweb'
import { defineChain } from 'thirdweb/chains'
import { createWallet, inAppWallet, type Wallet } from 'thirdweb/wallets'
import { celoMainnet } from '@/lib/celo'
import {
  getThirdwebClientId,
  getThirdwebPasskeyDomain,
  getWalletConnectProjectId,
} from '@/lib/wallet/config'

/** Shown in Thirdweb Connect modal (in-app wallet). Passkey is added only
 * after this device has one stored, so it can act as a shortcut. */
export const HUB_THIRDWEB_INAPP_AUTH_OPTIONS = [
  'email',
  'google',
  'x',
] as const

export function getThirdwebInAppAuthOptions(includePasskey: boolean) {
  return includePasskey
    ? [...HUB_THIRDWEB_INAPP_AUTH_OPTIONS, 'passkey' as const]
    : [...HUB_THIRDWEB_INAPP_AUTH_OPTIONS]
}

export function isThirdwebInAppWalletId(walletId: string | undefined): boolean {
  if (!walletId) return false
  return walletId === 'inApp' || walletId.includes('inApp') || walletId.includes('embedded')
}

export const THIRDWEB_SETUP_MESSAGE =
  'NEXT_PUBLIC_THIRDWEB_CLIENT_ID is required when NEXT_PUBLIC_WALLET_PROVIDER=thirdweb'

/**
 * Shared Thirdweb client config for MotusDAO Hub (Celo mainnet).
 */
export function getThirdwebChain() {
  const rpcUrl = celoMainnet.rpcUrls.default.http[0]
  return defineChain({
    id: celoMainnet.id,
    name: celoMainnet.name,
    nativeCurrency: celoMainnet.nativeCurrency,
    rpc: rpcUrl,
    blockExplorers: celoMainnet.blockExplorers?.default
      ? [{ name: celoMainnet.blockExplorers.default.name, url: celoMainnet.blockExplorers.default.url }]
      : undefined,
  })
}

export function createHubThirdwebClient(clientId: string) {
  return createThirdwebClient({ clientId })
}

export function tryCreateHubThirdwebClient(): ReturnType<typeof createThirdwebClient> | null {
  const clientId = getThirdwebClientId()
  if (!clientId) return null
  return createHubThirdwebClient(clientId)
}

export function getThirdwebConnectWallets(options: { includePasskey?: boolean } = {}): Wallet[] {
  const wallets: Wallet[] = [
    inAppWallet({
      executionMode: { mode: 'EOA' },
      auth: {
        options: getThirdwebInAppAuthOptions(Boolean(options.includePasskey)),
        passkeyDomain: getThirdwebPasskeyDomain(),
      },
    }),
    createWallet('io.metamask'),
  ]

  if (getWalletConnectProjectId()) {
    wallets.push(createWallet('walletConnect'))
  }

  return wallets
}