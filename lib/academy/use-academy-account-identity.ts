'use client'

import { useEffect, useState } from 'react'
import { useSiweSession } from '@/lib/auth/use-siwe-session'
import { useWallet } from '@/lib/wallet'

export type AcademyAccountIdentity = {
  email: string | null
  loading: boolean
  unlinked: boolean
  authenticated: boolean
}

type IdentityState = {
  key: string
  email: string | null
  loading: boolean
  unlinked: boolean
}

/**
 * Shows which Hub account (or wallet, when unlinked) owns the Academy session.
 * The key guard prevents an older response from painting the previous account.
 */
export function useAcademyAccountIdentity(): AcademyAccountIdentity {
  const { ready, authenticated } = useWallet()
  const { sessionState, isSessionReady, sessionUserId, eoaAddress } = useSiweSession()
  const identityKey = `${ready}:${authenticated}:${sessionState}:${isSessionReady}:${sessionUserId ?? ''}:${eoaAddress ?? ''}`

  const [state, setState] = useState<IdentityState>({
    key: identityKey,
    email: null,
    loading: false,
    unlinked: false,
  })

  useEffect(() => {
    if (!ready || !authenticated) {
      setState({ key: identityKey, email: null, loading: false, unlinked: false })
      return
    }

    if (!isSessionReady) {
      setState({
        key: identityKey,
        email: null,
        loading: sessionState === 'loading',
        unlinked: false,
      })
      return
    }

    if (!sessionUserId) {
      setState({ key: identityKey, email: null, loading: false, unlinked: true })
      return
    }

    const controller = new AbortController()
    setState({ key: identityKey, email: null, loading: true, unlinked: false })

    void fetch('/api/academy/account', {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (response) => {
        if (controller.signal.aborted) return
        if (!response.ok) {
          setState({
            key: identityKey,
            email: null,
            loading: false,
            unlinked: response.status === 401 || response.status === 403 || response.status === 404,
          })
          return
        }
        const body = (await response.json()) as { account?: { email?: unknown } }
        const email = typeof body.account?.email === 'string' ? body.account.email : null
        if (controller.signal.aborted) return
        setState({ key: identityKey, email, loading: false, unlinked: !email })
      })
      .catch(() => {
        if (controller.signal.aborted) return
        setState({ key: identityKey, email: null, loading: false, unlinked: false })
      })

    return () => controller.abort()
  }, [authenticated, identityKey, isSessionReady, ready, sessionState, sessionUserId])

  const current =
    state.key === identityKey
      ? state
      : { email: null, loading: sessionState === 'loading', unlinked: false }

  return {
    email: current.email,
    loading: current.loading,
    unlinked: current.unlinked,
    authenticated,
  }
}
