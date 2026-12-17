import type { ConfiguredWalletProvider } from './config'

export type LoginProviderChoice = 'thirdweb' | 'waap'

/**
 * Login choices in display order. Thirdweb is the primary path because it
 * provides a server-verifiable email; passkey becomes a shortcut after setup.
 * WaaP (Human Tech) stays available for existing accounts and is only offered
 * inside the WaaP tree.
 */
export function getLoginProviderOrder(params: {
  configuredProvider: ConfiguredWalletProvider
  thirdwebEnabled: boolean
}): LoginProviderChoice[] {
  if (params.configuredProvider === 'thirdweb') return ['thirdweb']
  return params.thirdwebEnabled ? ['thirdweb', 'waap'] : ['waap']
}
