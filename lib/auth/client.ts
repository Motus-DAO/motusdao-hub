import {
  getActiveSignerAddress,
  isUserRejectedSignError,
  signSiweMessage,
  SignMessageError,
} from './signing'
import {
  runHubSessionBootstrap,
  shouldBootstrapHubSession,
  type HubSessionSnapshot,
} from './hub-session'
import { isWalletLinkModeActive } from './wallet-link-mode'

export { isUserRejectedSignError, SignMessageError }

/**
 * Authenticated fetch — always sends session cookie.
 */
export async function authFetch(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  return fetch(input, {
    ...init,
    credentials: 'include',
  })
}

export type AppSession = {
  authenticated: boolean
  userId: string | null
  eoaAddress: string | null
  role: string | null
  isPlatformAdmin: boolean
  authProvider: string | null
}

export async function fetchAppSession(): Promise<AppSession> {
  const response = await authFetch('/api/auth/me')
  if (!response.ok) {
    return {
      authenticated: false,
      userId: null,
      eoaAddress: null,
      role: null,
      isPlatformAdmin: false,
      authProvider: null,
    }
  }

  const data = await response.json()
  return {
    authenticated: true,
    userId: data.userId ?? null,
    eoaAddress: data.eoaAddress ?? null,
    role: data.role ?? null,
    isPlatformAdmin: data.isPlatformAdmin === true,
    authProvider: data.authProvider ?? null,
  }
}

export async function establishSiweSession(params: {
  waapProvider: unknown
  authProvider?: 'waap' | 'privy' | 'thirdweb' | 'external'
  authProviderId?: string
  eoaAddress?: string
  signal?: AbortSignal
}): Promise<boolean> {
  const { waapProvider, authProvider, authProviderId, signal } = params

  const activeAddress = await getActiveSignerAddress(waapProvider, signal)

  const nonceParams = new URLSearchParams({ address: activeAddress })
  if (typeof window !== 'undefined') {
    nonceParams.set('origin', window.location.origin)
  }
  const nonceResponse = await authFetch(
    `/api/auth/nonce?${nonceParams.toString()}`,
    { signal }
  )
  if (!nonceResponse.ok) {
    const body = await nonceResponse.json().catch(() => ({}))
    throw new Error(
      (body as { error?: string }).error || 'Failed to request SIWE nonce'
    )
  }

  const { message } = await nonceResponse.json()
  const signature = await signSiweMessage(waapProvider, message, activeAddress, signal)

  const verifyResponse = await authFetch('/api/auth/verify', {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message,
      signature,
      authProvider,
      authProviderId,
    }),
  })

  if (!verifyResponse.ok) {
    const body = await verifyResponse.json().catch(() => ({}))
    throw new Error(
      (body as { error?: string }).error || 'Session verification failed'
    )
  }

  return true
}

let hubBootstrapInFlight: Promise<boolean> | null = null

export function waitForExistingHubBootstrap(): Promise<boolean> | null {
  return hubBootstrapInFlight
}

/**
 * Recreate motus_session after WaaP login when the Hub cookie is missing
 * or bound to a different signer. Shares one in-flight attempt so
 * overlapping SIWE consumers cannot double-prompt.
 */
export async function bootstrapHubSessionIfNeeded(params: {
  waapProvider: unknown
  authProvider?: 'waap' | 'privy' | 'thirdweb' | 'external'
  authProviderId?: string
  eoaAddress?: string
}): Promise<boolean> {
  if (hubBootstrapInFlight) {
    return hubBootstrapInFlight
  }

  hubBootstrapInFlight = (async () => {
    const session = await fetchAppSession()
    const snapshot: HubSessionSnapshot = {
      authenticated: session.authenticated,
      userId: session.userId,
      eoaAddress: session.eoaAddress,
    }
    const currentEoa = params.eoaAddress ?? null

    if (isWalletLinkModeActive()) {
      return Boolean(session.authenticated && session.userId)
    }

    if (
      !shouldBootstrapHubSession({
        walletReady: true,
        walletAuthenticated: true,
        currentEoa,
        session: snapshot,
        walletLinkMode: isWalletLinkModeActive(),
      })
    ) {
      return Boolean(session.authenticated && session.userId)
    }

    const result = await runHubSessionBootstrap({
      walletReady: true,
      walletAuthenticated: true,
      currentEoa,
      session: snapshot,
      establish: () => establishSiweSession(params),
    })

    return result === 'bootstrapped' || result === 'ready'
  })()

  try {
    return await hubBootstrapInFlight
  } finally {
    hubBootstrapInFlight = null
  }
}

export async function logoutAppSession(): Promise<void> {
  await authFetch('/api/auth/logout', { method: 'POST' })
}
