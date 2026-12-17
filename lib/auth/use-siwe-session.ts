'use client'

import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { usePathname } from 'next/navigation'
import { useWallet, useWalletProvider, useWallets } from '@/lib/wallet'
import { getEOAAddress } from '@/lib/wallet-utils'
import {
  establishSiweSession,
  fetchAppSession,
  isUserRejectedSignError,
  logoutAppSession,
  waitForExistingHubBootstrap,
  type AppSession,
} from '@/lib/auth/client'
import {
  resolveSignedSessionAction,
  sessionBelongsToWallet,
  SIWE_SESSION_LOADING_TIMEOUT_MS,
  SIWE_SIGN_TIMEOUT_MS,
} from '@/lib/auth/hub-session'
import { isWalletLinkModeActive } from '@/lib/auth/wallet-link-mode'
import { withSignTimeout, SignMessageError } from '@/lib/auth/signing'
import {
  releaseHiddenWaapOverlayInput,
  releaseWaapOverlayInput,
} from '@/lib/wallet/waap-modal-recovery'
import { AccountSetupDialog } from '@/components/auth/AccountSetupDialog'

export type SiweSessionState = 'loading' | 'ready' | 'needs_signature' | 'no_wallet'

export type SiweSessionValue = {
  sessionState: SiweSessionState
  signing: boolean
  signError: string | null
  eoaAddress: string | null
  signIn: () => Promise<boolean>
  refresh: () => Promise<void>
  /** Opens the global account setup when this wallet has no Hub user. */
  ensureAccount: () => Promise<boolean>
  isSessionReady: boolean
  /** Hub user behind the verified SIWE session; null while the minimal account is being set up. */
  sessionUserId: string | null
}

type SiweSessionControllerValue = SiweSessionValue & {
  accountSetupOpen: boolean
  completeAccountSetup: () => Promise<void>
  cancelAccountSetup: () => Promise<void>
}

const SiweSessionContext = createContext<SiweSessionValue | null>(null)

function useSiweSessionController(): SiweSessionControllerValue {
  const pathname = usePathname()
  const { ready, authenticated, user, providerId, login, logout } = useWallet()
  const { provider } = useWalletProvider()
  const { wallets } = useWallets()
  const eoaAddress = getEOAAddress(wallets)

  const [sessionState, setSessionState] = useState<SiweSessionState>('loading')
  const [sessionUserId, setSessionUserId] = useState<string | null>(null)
  const [signing, setSigning] = useState(false)
  const [signError, setSignError] = useState<string | null>(null)
  const [accountSetupOpen, setAccountSetupOpen] = useState(false)
  const signingLockRef = useRef(false)
  const signAbortRef = useRef<AbortController | null>(null)
  const acceptedEoaRef = useRef<string | null>(null)
  const accountSetupPromiseRef = useRef<Promise<boolean> | null>(null)
  const accountSetupResolveRef = useRef<((success: boolean) => void) | null>(null)

  if (
    !isWalletLinkModeActive() &&
    sessionState === 'ready' &&
    eoaAddress &&
    acceptedEoaRef.current &&
    !sessionBelongsToWallet(acceptedEoaRef.current, eoaAddress)
  ) {
    acceptedEoaRef.current = null
    setSessionUserId(null)
    setSessionState('loading')
  }

  useEffect(() => {
    return () => signAbortRef.current?.abort()
  }, [])

  useEffect(() => {
    return () => {
      const resolve = accountSetupResolveRef.current
      accountSetupResolveRef.current = null
      accountSetupPromiseRef.current = null
      resolve?.(false)
    }
  }, [])

  const refreshSession = useCallback(async (): Promise<AppSession | null> => {
    if (!ready) return null

    if (!authenticated) {
      setSessionUserId(null)
      setSessionState('no_wallet')
      setSignError(null)
      return null
    }

    if (!eoaAddress) {
      if (authenticated) {
        setSessionUserId(null)
        setSessionState('needs_signature')
      }
      return null
    }

    try {
      const session = await fetchAppSession()
      if (sessionBelongsToWallet(session.eoaAddress, eoaAddress)) {
        acceptedEoaRef.current = eoaAddress.toLowerCase()
        setSessionUserId(session.userId)
        setSessionState('ready')
        setSignError(null)
        return session
      }

      acceptedEoaRef.current = null
      if (isWalletLinkModeActive() && session.authenticated && session.userId) {
        acceptedEoaRef.current = session.eoaAddress?.toLowerCase() ?? null
        setSessionUserId(session.userId)
        setSessionState('ready')
        setSignError(null)
        return session
      }
      if (session.authenticated) {
        await logoutAppSession()
      }
      setSessionUserId(null)
      setSessionState('needs_signature')
      setSignError(null)
      return null
    } catch (error) {
      setSessionUserId(null)
      setSessionState('needs_signature')
      setSignError(
        error instanceof Error
          ? error.message
          : 'No se pudo verificar la sesión. Intenta de nuevo.'
      )
      return null
    }
  }, [ready, authenticated, eoaAddress])

  const refresh = useCallback(async () => {
    await refreshSession()
  }, [refreshSession])

  useEffect(() => {
    void refreshSession()
  }, [refreshSession])

  useEffect(() => {
    if (sessionState !== 'loading' || accountSetupOpen) return

    const timeout = window.setTimeout(() => {
      setSessionState(authenticated ? 'needs_signature' : 'no_wallet')
      setSignError('La verificación de sesión tardó demasiado. Intenta de nuevo.')
    }, SIWE_SESSION_LOADING_TIMEOUT_MS)

    return () => window.clearTimeout(timeout)
  }, [sessionState, authenticated, accountSetupOpen])

  const ensureAccount = useCallback(async (): Promise<boolean> => {
    if (isWalletLinkModeActive()) return false
    if (accountSetupPromiseRef.current) return accountSetupPromiseRef.current

    // Reserve the in-flight setup before the async session check so the
    // auto-open effect and signIn cannot create two dialogs/promises.
    let resolveSetup: (success: boolean) => void = () => undefined
    const pending = new Promise<boolean>((resolve) => {
      resolveSetup = resolve
    })
    accountSetupPromiseRef.current = pending
    accountSetupResolveRef.current = resolveSetup

    const session = await refreshSession()
    if (!session?.authenticated) {
      accountSetupPromiseRef.current = null
      accountSetupResolveRef.current = null
      resolveSetup(false)
      return false
    }
    if (session.userId) {
      accountSetupPromiseRef.current = null
      accountSetupResolveRef.current = null
      resolveSetup(true)
      return true
    }

    // The user is authenticated by wallet but has no Hub account yet. Hold the
    // normal UI in its loading state until the shared setup dialog completes.
    setSignError(null)
    setSessionState('loading')
    setAccountSetupOpen(true)
    return pending
  }, [refreshSession])

  // A pre-existing unlinked session (page reload, cookie from another flow)
  // also gets the same setup dialog instead of a page-specific dead-end state.
  useEffect(() => {
    if (isWalletLinkModeActive()) return
    if (sessionState !== 'ready' || sessionUserId) return
    // The emailed purchase claim proves the mailbox and completes the account
    // through its own endpoint. Do not pre-empt it with an extra OTP dialog.
    if (pathname?.startsWith('/academia/activar')) return
    void ensureAccount()
  }, [ensureAccount, sessionState, sessionUserId, pathname])

  const completeAccountSetup = useCallback(async () => {
    const resolve = accountSetupResolveRef.current
    const session = await refreshSession()
    accountSetupResolveRef.current = null
    accountSetupPromiseRef.current = null
    setAccountSetupOpen(false)
    resolve?.(Boolean(session?.authenticated && session.userId))
  }, [refreshSession])

  const cancelAccountSetup = useCallback(async () => {
    const resolve = accountSetupResolveRef.current
    accountSetupResolveRef.current = null
    accountSetupPromiseRef.current = null
    setAccountSetupOpen(false)
    resolve?.(false)

    await logoutAppSession().catch(() => undefined)
    await logout().catch(() => undefined)
    // Let the user immediately pick the account/wallet that actually owns
    // their existing Hub user instead of leaving them on an unlinked screen.
    void login().catch(() => undefined)
  }, [login, logout])

  const signIn = useCallback(async () => {
    if (isWalletLinkModeActive()) {
      setSignError(
        'Estás vinculando otra wallet. Usa «Firmar SIWE y vincular» o cancela antes de iniciar sesión.'
      )
      return false
    }

    if (!provider) {
      setSignError('Wallet no disponible. Recarga la página e intenta de nuevo.')
      return false
    }

    if (signingLockRef.current) {
      return false
    }
    signingLockRef.current = true

    setSigning(true)
    setSignError(null)
    const abortController = new AbortController()
    signAbortRef.current = abortController
    let signingFinalized = false

    // The WaaP/SIWE modal must release its hidden input overlay *before* the
    // account setup dialog opens, otherwise the email/code controls can be
    // blocked while this promise waits for the dialog.
    const finalizeSigningUi = () => {
      if (signingFinalized) return
      signingFinalized = true
      if (signAbortRef.current === abortController) {
        signAbortRef.current = null
      }
      signingLockRef.current = false
      setSigning(false)
      releaseHiddenWaapOverlayInput()
      window.setTimeout(() => {
        releaseHiddenWaapOverlayInput()
        releaseWaapOverlayInput()
      }, 300)
    }

    const settleSignedSession = async (session: AppSession | null): Promise<boolean> => {
      const action = resolveSignedSessionAction(session)
      if (action === 'missing_session') {
        setSignError(
          'No pudimos guardar tu sesión. Revisa las cookies del navegador e intenta de nuevo.'
        )
        setSessionState('needs_signature')
        return false
      }
      if (action === 'ready') return true
      finalizeSigningUi()
      return ensureAccount()
    }

    try {
      const inFlight = waitForExistingHubBootstrap()
      if (inFlight) {
        try {
          const ok = await withSignTimeout(
            inFlight,
            SIWE_SIGN_TIMEOUT_MS,
            'La firma en curso no respondió. Intenta de nuevo.'
          )
          if (ok) {
            const session = await refreshSession()
            return settleSignedSession(session)
          }
        } catch (error) {
          // This operation has no cancellation handle. Do not create a second
          // wallet prompt while the first one may still be pending.
          throw error
        }
      }

      const authProvider =
        providerId === 'external'
          ? 'external'
          : providerId === 'privy'
            ? 'privy'
            : providerId === 'thirdweb'
              ? 'thirdweb'
              : 'waap'

      await withSignTimeout(
        establishSiweSession({
          waapProvider: provider,
          authProvider,
          authProviderId: user?.id,
          eoaAddress: eoaAddress ?? undefined,
          signal: abortController.signal,
        }),
        SIWE_SIGN_TIMEOUT_MS,
        'La firma tardó demasiado. Revisa si hay un popup de wallet bloqueado e intenta de nuevo.',
        () => abortController.abort()
      )

      const session = await refreshSession()
      return settleSignedSession(session)
    } catch (error) {
      // Cancels the SDK request and lets WaaP hide its own modal. Never remove
      // SDK-owned iframe nodes directly; that leaves its request queue stale.
      abortController.abort()

      if (error instanceof SignMessageError) {
        const hint = error.attempts[0]
        setSignError(
          hint && process.env.NODE_ENV === 'development'
            ? `${error.message} Detalle: ${hint}`
            : error.message
        )
      } else if (isUserRejectedSignError(error)) {
        setSignError('Rechazaste la firma. Intenta de nuevo y acepta la solicitud en tu wallet.')
      } else {
        setSignError(
          error instanceof Error
            ? error.message
            : 'No se pudo firmar el mensaje de verificación.'
        )
      }
      setSessionState('needs_signature')
      return false
    } finally {
      finalizeSigningUi()
    }
  }, [provider, user?.id, eoaAddress, refreshSession, providerId, ensureAccount])

  return {
    sessionState,
    signing,
    signError,
    eoaAddress,
    signIn,
    refresh,
    ensureAccount,
    isSessionReady: sessionState === 'ready',
    sessionUserId,
    accountSetupOpen,
    completeAccountSetup,
    cancelAccountSetup,
  }
}

export function SiweSessionProvider({ children }: { children: ReactNode }) {
  const value = useSiweSessionController()
  const { accountSetupOpen, completeAccountSetup, cancelAccountSetup, ...sessionValue } = value

  return createElement(
    SiweSessionContext.Provider,
    { value: sessionValue },
    children,
    createElement(AccountSetupDialog, {
      open: accountSetupOpen,
      onAccountReady: completeAccountSetup,
      onUseAnotherAccount: cancelAccountSetup,
    })
  )
}

export function useSiweSession(): SiweSessionValue {
  const ctx = useContext(SiweSessionContext)
  if (!ctx) {
    throw new Error('useSiweSession must be used within SiweSessionProvider')
  }
  return ctx
}
