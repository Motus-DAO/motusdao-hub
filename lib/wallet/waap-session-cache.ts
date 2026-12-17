import type { WalletUser } from './types'

/**
 * Reads the cached WaaP user only when the cache belongs to the current wallet.
 * Legacy caches without a wallet address are rejected: an email from a previous
 * wallet must never be offered as the current user's provider email.
 */
export function readCachedWaapUserForAddress(
  raw: string | null | undefined,
  address: string
): WalletUser | null {
  if (!raw || !address) return null

  try {
    const parsed = JSON.parse(raw) as Partial<WalletUser>
    const cachedAddress = parsed?.wallet?.address
    if (
      typeof cachedAddress !== 'string' ||
      cachedAddress.toLowerCase() !== address.toLowerCase()
    ) {
      return null
    }

    if (typeof parsed.id !== 'string' || !parsed.id) return null
    return parsed as WalletUser
  } catch {
    return null
  }
}

export function cachedWaapEmail(user: WalletUser | null | undefined): string | null {
  const email = user?.email?.address || user?.google?.email
  return email && email.includes('@') ? email : null
}
