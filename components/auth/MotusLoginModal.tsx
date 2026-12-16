'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import { createPortal } from 'react-dom'
import {
  ChevronDown,
  Globe,
  Loader2,
  Mail,
  Smartphone,
  Wallet,
  X,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/lib/store'
import { CTAButton } from '@/components/ui/CTAButton'
import { GradientText } from '@/components/ui/GradientText'
import { useWalletContext } from '@/lib/wallet/WalletContext'
import { useThirdwebFallback } from '@/lib/wallet/thirdweb-fallback-context'
import { isThirdwebFallbackEnabled } from '@/lib/wallet/config'
import { resolveConnectRoute } from '@/lib/wallet/safari-connect-route'
import { trackCta } from '@/lib/track-cta'

export type MotusLoginModalProps = {
  isOpen: boolean
  onClose: () => void
  /** Completes the pending login waiter after the provider finishes its flow. */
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
  const { login: connectDirect, ready } = useWalletContext()
  const thirdweb = useThirdwebFallback()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [mounted, setMounted] = useState(false)
  const [showOtherMethods, setShowOtherMethods] = useState(false)

  const thirdwebEnabled = isThirdwebFallbackEnabled() && thirdweb.enabled

  useEffect(() => {
    setMounted(true)
  }, [])

  useEffect(() => {
    if (isOpen) {
      setShowOtherMethods(false)
      setError(null)
      setLoading(false)
    }
  }, [isOpen])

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

  const runConnect = async (target: 'waap' | 'thirdweb', choseAlternate: boolean) => {
    setLoading(true)
    setError(null)
    const route = resolveConnectRoute(target, choseAlternate)
    trackCta('Inicia sesión', {
      location,
      connect_route: route,
      provider: target,
    })

    try {
      if (target === 'thirdweb') {
        if (!thirdwebEnabled) {
          throw new Error('Thirdweb no está disponible en este entorno.')
        }
        await thirdweb.connectWithThirdweb()
      } else {
        await connectDirect()
      }
      // Wait for the provider to finish its entire login flow before closing.
      // Closing on the authenticated flag alone can race WaaP's email/consent
      // step and leave the next SIWE signature request competing with it.
      if (onSuccess) onSuccess()
      else onClose()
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

  const content = (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="motus-login-title"
      onClick={onClose}
    >
      <div className={glassCard} onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 rounded-xl p-2 transition-colors hover:bg-foreground/10"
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
          <p className="mt-2 text-sm text-muted-foreground max-w-sm">
            Entra o crea tu cuenta con correo o Google. Después firmamos un
            mensaje (sin gas) para verificar tu wallet.
          </p>
        </div>

        {error ? <p className="mb-3 text-sm text-red-400">{error}</p> : null}

        <div className="flex flex-col gap-3">
          <CTAButton
            type="button"
            size="lg"
            className="w-full gap-2"
            disabled={!ready || loading}
            onClick={() => void runConnect('waap', false)}
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
            {loading ? 'Abriendo…' : 'Continuar con correo'}
          </CTAButton>

          <CTAButton
            type="button"
            size="lg"
            variant="secondary"
            className="w-full gap-2"
            disabled={!ready || loading}
            onClick={() => void runConnect('waap', false)}
          >
            <Globe className="h-4 w-4" />
            Continuar con Google
          </CTAButton>

          <p className="text-center text-[11px] leading-relaxed text-muted-foreground">
            Human Tech (WaaP) abre su ventana segura con correo y Google. Elige
            el método ahí; después verificamos tu sesión.
          </p>

          <button
            type="button"
            onClick={() => setShowOtherMethods((value) => !value)}
            aria-expanded={showOtherMethods}
            className="flex w-full items-center justify-center gap-1.5 py-1 text-sm text-mauve-300 underline-offset-2 hover:text-mauve-200 hover:underline"
          >
            {showOtherMethods ? 'Ocultar otros métodos' : 'Ver otros métodos'}
            <ChevronDown
              className={cn(
                'h-4 w-4 transition-transform',
                showOtherMethods && 'rotate-180'
              )}
              aria-hidden
            />
          </button>

          {showOtherMethods ? (
            <div className="space-y-2 rounded-2xl border border-border/60 bg-foreground/5 p-3">
              <button
                type="button"
                disabled={!ready || loading}
                onClick={() => void runConnect('waap', false)}
                className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm text-foreground transition hover:bg-foreground/5 disabled:opacity-40"
              >
                <Wallet className="h-4 w-4 shrink-0 text-mauve-300" />
                Wallet externa
              </button>
              <button
                type="button"
                disabled={!ready || loading}
                onClick={() => void runConnect('waap', false)}
                className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm text-foreground transition hover:bg-foreground/5 disabled:opacity-40"
              >
                <Globe className="h-4 w-4 shrink-0 text-mauve-300" />
                Otras redes sociales
              </button>
              <button
                type="button"
                disabled={!ready || loading}
                onClick={() => void runConnect('waap', false)}
                className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm text-foreground transition hover:bg-foreground/5 disabled:opacity-40"
              >
                <Smartphone className="h-4 w-4 shrink-0 text-mauve-300" />
                Teléfono
              </button>

              {thirdwebEnabled ? (
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void runConnect('thirdweb', true)}
                  className="flex w-full items-center gap-2 rounded-xl border border-border/60 px-3 py-2 text-left text-sm text-foreground transition hover:bg-foreground/5 disabled:opacity-40"
                >
                  <Wallet className="h-4 w-4 shrink-0 text-mauve-300" />
                  Acceder con Thirdweb (alternativo)
                </button>
              ) : null}

              <p className="px-1 pt-1 text-[11px] leading-relaxed text-muted-foreground">
                Wallets externas, teléfono y otras redes dependen de la
                configuración de Human Tech. Thirdweb queda como respaldo si
                Human Tech no responde.
              </p>
            </div>
          ) : null}

          <CTAButton
            type="button"
            variant="secondary"
            size="lg"
            className="w-full"
            onClick={onClose}
          >
            Cancelar
          </CTAButton>
        </div>
      </div>
    </div>
  )

  return createPortal(content, document.body)
}
