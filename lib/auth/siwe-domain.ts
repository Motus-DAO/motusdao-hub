import { AuthError } from './errors'
import {
  getAllowedHosts,
  getAppOrigin,
  isAllowedOrigin,
  resolveAllowedOrigin,
} from './allowed-origins'

/** Hosts that may appear in a SIWE message domain field. Never trust raw x-forwarded-host alone. */
export function getAllowedSiweDomains(): Set<string> {
  return getAllowedHosts()
}

/** Domain embedded in issued SIWE messages (from env, not forwarded headers). */
export function getSiweIssueDomain(): string {
  return new URL(getAppOrigin()).host
}

/**
 * Issue SIWE for the allowed host the browser is actually on, including
 * Academia/Hub rewrites. Unknown hosts fall back to the canonical app domain.
 */
export function resolveSiweIssueDomain(requestOrigin?: string): string {
  return new URL(resolveAllowedOrigin(requestOrigin)).host
}

export function assertAllowedSiweDomain(domain: string): void {
  const normalized = domain.trim().toLowerCase()
  if (!getAllowedHosts().has(normalized)) {
    throw new AuthError(401, 'Sign-in domain is not allowed')
  }
}

/** The SIWE URI must point at one of the allowed Academia/Hub origins. */
export function assertAllowedSiweUri(uri: string | undefined): void {
  if (!uri || !isAllowedOrigin(uri)) {
    throw new AuthError(401, 'Sign-in URI is not allowed')
  }
}
