'use client'

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { Fingerprint, Loader2, X } from 'lucide-react'
import { CTAButton } from '@/components/ui/CTAButton'
import { useSiweSession } from '@/lib/auth/use-siwe-session'
import { useWallets } from '@/lib/wallet'
import { useWalletContext } from '@/lib/wallet/WalletContext'

const DISMISS_KEY_PREFIX = 'motus_passkey_prompt_dismissed:'

function dismissKey(address: string): string {
  return `${DISMISS_KEY_PREFIX}${address.toLowerCase()}`
}

/**
 * One-time, non-blocking shortcut offer after a Thirdweb in-app login.
 * The browser will still ask Face ID/Touch ID when the user taps the button.
 */
export function PasskeySetupPrompt() {
  const pathname = usePathname()
  const { passkey } = useWalletContext()
  const { isSessionReady } = useSiweSession()
  const { wallets } = useWallets()
  const address = wallets[0]?.address ?? null
  const [dismissed, setDismissed] = useState(false)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setError(null)
    if (!address) {
      setDismissed(false)
      return
    }
    try {
      setDismissed(sessionStorage.getItem(dismissKey(address)) === '1')
    } catch {
      setDismissed(false)
    }
  }, [address])

  if (
    !passkey.canCreate ||
    !isSessionReady ||
    !address ||
    dismissed ||
    pathname?.startsWith('/academia/activar')
  ) {
    return null
  }

  const handleCreate = async () => {
    setCreating(true)
    setError(null)
    try {
      await passkey.create()
    } catch (createError) {
      setError(
        createError instanceof Error
          ? createError.message
          : 'No se pudo activar el passkey. Intenta de nuevo.'
      )
    } finally {
      setCreating(false)
    }
  }

  const handleDismiss = () => {
    try {
      sessionStorage.setItem(dismissKey(address), '1')
    } catch {
      // ignore storage failures; the prompt still closes for this render
    }
    setDismissed(true)
  }

  return (
    <div
      role="status"
      className="fixed inset-x-3 bottom-3 z-40 mx-auto max-w-md rounded-2xl border border-border bg-background/95 p-4 shadow-2xl backdrop-blur-xl sm:inset-x-auto sm:right-4 sm:bottom-4"
    >
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-mauve-500/15 text-mauve-300">
          <Fingerprint className="h-5 w-5" aria-hidden />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-foreground">
            Entra más rápido con Face ID o Touch ID
          </p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Activa un passkey en este dispositivo para tu próxima sesión.
          </p>
          {error ? <p className="mt-2 text-xs text-red-400">{error}</p> : null}
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <CTAButton
              type="button"
              size="sm"
              className="gap-2"
              disabled={creating}
              onClick={() => void handleCreate()}
            >
              {creating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Fingerprint className="h-4 w-4" />
              )}
              {creating ? 'Activando…' : 'Activar passkey'}
            </CTAButton>
            <button
              type="button"
              disabled={creating}
              onClick={handleDismiss}
              className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline disabled:opacity-40"
            >
              Ahora no
            </button>
          </div>
        </div>
        <button
          type="button"
          disabled={creating}
          onClick={handleDismiss}
          aria-label="Cerrar"
          className="rounded-lg p-1.5 text-muted-foreground transition hover:bg-foreground/5 hover:text-foreground disabled:opacity-40"
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>
    </div>
  )
}
