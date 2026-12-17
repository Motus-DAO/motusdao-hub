'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Wallet, X } from 'lucide-react'

import { AccountSetupForm } from '@/components/auth/AccountSetupForm'

export type AccountSetupDialogProps = {
  open: boolean
  onAccountReady: () => Promise<void> | void
  onUseAnotherAccount: () => Promise<void> | void
}

/**
 * One blocking account setup/link step for the whole Hub. It is rendered by the
 * SIWE provider, so pages and checkout never need their own registration form.
 */
export function AccountSetupDialog({
  open,
  onAccountReady,
  onUseAnotherAccount,
}: AccountSetupDialogProps) {
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  if (!open || !mounted) return null

  return createPortal(
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-setup-title"
      aria-describedby="account-setup-description"
    >
      <div className="relative max-h-[calc(100vh-2rem)] w-full max-w-md overflow-y-auto rounded-3xl border border-border bg-background p-6 shadow-2xl sm:p-8">
        <button
          type="button"
          onClick={() => void onUseAnotherAccount()}
          className="absolute right-4 top-4 rounded-xl p-2 text-muted-foreground transition hover:bg-foreground/5 hover:text-foreground"
          aria-label="Cerrar y usar otra cuenta"
        >
          <X className="h-4 w-4" aria-hidden />
        </button>

        <div className="mb-5 pr-8">
          <div className="mb-3 inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Wallet className="h-5 w-5" aria-hidden />
          </div>
          <h2
            id="account-setup-title"
            className="font-heading text-xl font-semibold text-foreground"
          >
            Completa tu cuenta
          </h2>
          <p
            id="account-setup-description"
            className="mt-1.5 text-sm leading-relaxed text-muted-foreground"
          >
            Confirma tu correo para continuar.
          </p>
        </div>

        <AccountSetupForm onAccountReady={onAccountReady} />
      </div>
    </div>,
    document.body
  )
}
