export type ConfiguredWalletProvider = 'waap' | 'thirdweb'

const VALID_PROVIDERS = new Set<ConfiguredWalletProvider>(['waap', 'thirdweb'])

/**
 * Active wallet vendor for the client bundle.
 * Set `NEXT_PUBLIC_WALLET_PROVIDER=thirdweb` for full-tree debug; default `waap`.
 */
export function getConfiguredWalletProvider(): ConfiguredWalletProvider {
  const raw = process.env.NEXT_PUBLIC_WALLET_PROVIDER?.toLowerCase()
  if (raw === 'privy') {
    return 'waap'
  }
  if (raw && VALID_PROVIDERS.has(raw as ConfiguredWalletProvider)) {
    return raw as ConfiguredWalletProvider
  }
  return 'waap'
}

export function getThirdwebClientId(): string | undefined {
  const clientId = process.env.NEXT_PUBLIC_THIRDWEB_CLIENT_ID?.trim()
  return clientId || undefined
}

/**
 * Optional shared WebAuthn RP ID. Leave unset so Thirdweb uses the current
 * browser hostname (required when the same build serves app.motusdao.org and
 * academia.motusdao.org). Setting a parent domain such as `motusdao.org`
 * shares passkeys across subdomains, but credentials created with a different
 * RP ID stop being usable.
 */
export function getThirdwebPasskeyDomain(): string | undefined {
  const explicit = process.env.NEXT_PUBLIC_THIRDWEB_PASSKEY_DOMAIN?.trim().toLowerCase()
  return explicit || undefined
}

/**
 * Hidden Thirdweb connect while `NEXT_PUBLIC_WALLET_PROVIDER` stays `waap` (default).
 * Off when client id missing or `NEXT_PUBLIC_THIRDWEB_FALLBACK_ENABLED=false`.
 */
export function isThirdwebFallbackEnabled(): boolean {
  if (process.env.NEXT_PUBLIC_THIRDWEB_FALLBACK_ENABLED === 'false') {
    return false
  }
  if (getConfiguredWalletProvider() !== 'waap') {
    return false
  }
  return Boolean(getThirdwebClientId())
}

/**
 * Public WalletConnect Cloud project id for the MotusDAO client. Project ids
 * are not secrets (they ship in the client bundle). Keep the env override for
 * environment-specific projects, and fall back to the app project so wallet
 * login stays available in deployments that do not set the env var.
 */
export const DEFAULT_WALLETCONNECT_PROJECT_ID = '3233f1c298e7c8fdc2fba0bf4d271a3b'

/**
 * WalletConnect Cloud project id. Silk/WaaP docs use
 * NEXT_PUBLIC_WALLET_CONNECT_PROJECT_ID; this repo historically used
 * NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID. Accept both.
 */
export function getWalletConnectProjectId(): string {
  const projectId = (
    process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID ||
    process.env.NEXT_PUBLIC_WALLET_CONNECT_PROJECT_ID
  )?.trim()
  return projectId || DEFAULT_WALLETCONNECT_PROJECT_ID
}
