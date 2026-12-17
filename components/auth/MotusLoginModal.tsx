'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import { usePathname } from 'next/navigation'
import { createPortal } from 'react-dom'
import { Fingerprint, Globe, Loader2, Wallet, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/lib/store'
import { CTAButton } from '@/components/ui/CTAButton'
import { GradientText } from '@/components/ui/GradientText'
import { useWaaP } from '@/lib/contexts/WaaPProvider'
import { useSiweSession } from '@/lib/auth/use-siwe-session'
import { useWalletProvider } from '@/lib/wallet'
import { useThirdwebFallback } from '@/lib/wallet/thirdweb-fallback-context'
import { isThirdwebFallbackEnabled } from '@/lib/wallet/config'
import { getLoginProviderOrder } from '@/lib/wallet/login-provider'
import { useWalletContext } from '@/lib/wallet/WalletContext'
import { resolveConnectRoute } from '@/lib/wallet/safari-connect-route'
import { trackCta } from '@/lib/track-cta'

const SESSION_AFTER_LOGIN_TIMEOUT_MS = 30_000

export type MotusLoginModalProps = {
  isOpen: boolean
  onClose: () => void
  /** Completes the pending login waiter after the provider and SIWE finish. */
  onSuccess?: () => void
  /** For analytics (e.g. topbar, booking). */
  location?: string
}

function isCancelledLogin(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  return /cancel|closed/i.test(error.message)
}

export function MotusLoginModal({
  isOpen,
  onClose,
  onSuccess,
  location = 'modal',
}: MotusLoginModalProps) {
  const { theme } = useUIStore()
  const { login: connectDirect, ready, configuredProvider, authenticated, passkey } =
    useWalletContext()
  const { signIn, isSessionReady, sessionUserId, ensureAccount } = useSiweSession()
  const { provider: walletProvider, isReady: walletProviderReady } = useWalletProvider()
  const pathname = usePathname()
  const waap = useWaaP()
  const thirdweb = useThirdwebFallback()
  const [loading, setLoading] = useState(false)
  const [pendingAuth, setPendingAuth] = useState<'thirdweb' | 'waap' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [mounted, setMounted] = useState(false)

  const thirdwebEnabled = isThirdwebFallbackEnabled() && thirdweb.enabled
  const loginProviders = getLoginProviderOrder({
    configuredProvider,
    thirdwebEnabled: configuredProvider === 'thirdweb' ? true : thirdwebEnabled,
  })
  const primaryProvider = loginProviders[0]
  const waapAvailable = loginProviders.includes('waap')
  const primaryReady =
    primaryProvider === 'thirdweb'
      ? configuredProvider === 'thirdweb'
        ? ready
        : thirdwebEnabled
      : waap.ready
  const busy = loading || pendingAuth !== null
  const providerReadyForAuth =
    pendingAuth === 'thirdweb'
      ? configuredProvider === 'thirdweb'
        ? walletProviderReady && Boolean(walletProvider)
        : thirdweb.isActive && Boolean(thirdweb.eip1193Provider)
      : walletProviderReady && Boolean(walletProvider) && !thirdweb.isActive

  useEffect(() => {
    setMounted(true)
  }, [])

  useEffect(() => {
    if (isOpen) {
      setError(null)
      setLoading(false)
      setPendingAuth(null)
    }
  }, [isOpen])

  useEffect(() => {
    if (!pendingAuth) return

    const timeout = window.setTimeout(() => {
      setPendingAuth(null)
      setLoading(false)
      setError('No pudimos verificar tu sesión. Intenta de nuevo.')
    }, SESSION_AFTER_LOGIN_TIMEOUT_MS)

    return () => window.clearTimeout(timeout)
  }, [pendingAuth])

  useEffect(() => {
    if (!pendingAuth || !authenticated || !providerReadyForAuth) return

    setPendingAuth(null)
    setLoading(true)

    const finish = (ok: boolean) => {
      setLoading(false)
      if (!ok) {
        setError(
          'No pudimos verificar tu sesión con la wallet. Intenta de nuevo y acepta la solicitud.'
        )
        return
      }
      if (onSuccess) onSuccess()
      else onClose()
    }

    // The emailed purchase link proves the mailbox and its claim endpoint
    // creates/links the account itself. Do not pre-empt it with SIWE here.
    if (pathname?.startsWith('/academia/activar')) {
      finish(true)
      return
    }

    if (isSessionReady) {
      if (sessionUserId) finish(true)
      else void ensureAccount().then(finish).catch(() => finish(false))
      return
    }

    void signIn().then(finish).catch(() => finish(false))
  }, [
    pendingAuth,
    authenticated,
    providerReadyForAuth,
    isSessionReady,
    sessionUserId,
    signIn,
    ensureAccount,
    pathname,
    onSuccess,
    onClose,
  ])

  if (!isOpen || !mounted) return null

  const glassCard = cn(
    'relative w-full max-w-md rounded-3xl border p-6 sm:p-8 backdrop-blur-xl backdrop-saturate-150 shadow-lg',
    theme === 'light' &&
      'border-black/10 bg-white/60 shadow-[0_8px_40px_rgba(0,0,0,0.12),inset_0_1px_0_rgba(255,255,255,0.55)]',
    theme === 'dark' &&
      'border-white/14 bg-white/[0.08] shadow-[0_8px_40px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.12)]',
    theme === 'matrix' &&
      'rounded-none border-[var(--matrix-border)] bg-black/90 shadow-[0_8px_24px_rgba(0,0,0,0.5),0_0_20px_rgba(0,255,65,0.1)]'
  )

  const runConnect = async (target: 'waap' | 'thirdweb') => {
    setLoading(true)
    setError(null)
    const route = resolveConnectRoute(
      target,
      target === 'waap' && primaryProvider !== 'waap'
    )
    trackCta('Inicia sesión', {
      location,
      connect_route: route,
      provider: target,
    })

    try {
      if (target === 'thirdweb') {
        if (configuredProvider === 'thirdweb') {
          await connectDirect()
        } else {
          if (!thirdwebEnabled) {
            throw new Error('Thirdweb no está disponible en este entorno.')
          }
          await thirdweb.connectWithThirdweb()
        }
      } else {
        if (!waapAvailable) {
          throw new Error('Human Tech no está disponible en este entorno.')
        }
        if (thirdweb.isActive) {
          await thirdweb.clearThirdwebFallback()
        }
        await waap.login()
      }
      // Keep the modal in charge of the follow-up SIWE so login finishes as
      // one flow instead of closing and asking for another click.
      setPendingAuth(target)
    } catch (err) {
      if (isCancelledLogin(err)) {
        onClose()
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'No se pudo abrir el inicio de sesión. Intenta de nuevo.'
        )
      }
    } finally {
      setLoading(false)
    }
  }

  const runPasskeySignIn = async () => {
    setLoading(true)
    setError(null)
    trackCta('Inicia sesión', {
      location,
      connect_route: 'passkey_signin',
      provider: 'thirdweb',
    })

    try {
      await passkey.signIn()
      setPendingAuth('thirdweb')
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo iniciar sesión con passkey. Entra con Google o correo.'
      )
    } finally {
      setLoading(false)
    }
  }

  const content = (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="motus-login-title"
      onClick={busy ? undefined : onClose}
    >
      <div className={glassCard} onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          onClick={onClose}
          disabled={busy}
          className="absolute right-4 top-4 rounded-xl p-2 transition-colors hover:bg-foreground/10 disabled:opacity-40"
          aria-label="Cerrar"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="mb-6 flex flex-col items-center text-center">
          <Image
            src="/logo.svg"
            alt="MotusDAO"
            width={48}
            height={48}
            className="mb-3 h-12 w-12 object-contain"
          />
          <h2 id="motus-login-title" className="text-2xl font-bold tracking-tight">
            <GradientText as="span">Inicia sesión</GradientText>
          </h2>
        </div>

        {error ? <p className="mb-3 text-sm text-red-400">{error}</p> : null}

        <div className="flex flex-col gap-3">
          <CTAButton
            type="button"
            size="lg"
            className="w-full gap-2"
            disabled={!primaryReady || busy}
            onClick={() => void runConnect(primaryProvider)}
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : primaryProvider === 'thirdweb' ? (
              <Wallet className="h-4 w-4" />
            ) : (
              <Globe className="h-4 w-4" />
            )}
            {busy ? (pendingAuth ? 'Verificando…' : 'Abriendo…') : 'Continuar'}
          </CTAButton>

          {primaryProvider === 'thirdweb' ? (
            <>
              <p className="text-center text-xs text-muted-foreground">
                Con Google, correo{passkey.available ? ' o passkey' : ''}.
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={() => void runPasskeySignIn()}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-border/60 bg-foreground/[0.03] px-3 py-2 text-sm font-medium text-foreground transition hover:bg-foreground/5 disabled:opacity-40"
              >
                <Fingerprint className="h-4 w-4" aria-hidden />
                Ya tengo passkey
              </button>
            </>
          ) : null}

          {loginProviders.length > 1 ? (
            <button
              type="button"
              disabled={busy || !waap.ready}
              onClick={() => void runConnect('waap')}
              className="flex w-full items-center justify-center gap-1.5 py-1 text-sm text-mauve-300 underline-offset-2 hover:text-mauve-200 hover:underline disabled:opacity-40"
            >
              Ya tengo cuenta con Human Tech
            </button>
          ) : null}
        </div>
      </div>
    </div>
  )

  return createPortal(content, document.body)
}
