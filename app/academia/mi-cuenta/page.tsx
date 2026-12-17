'use client'

import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { Camera, LogOut, Wallet, X } from 'lucide-react'
import { CTAButton } from '@/components/ui/CTAButton'
import { GlassCard } from '@/components/ui/GlassCard'
import { PasskeyManagerPanel } from '@/components/profile/PasskeyManagerPanel'
import { GradientText } from '@/components/ui/GradientText'
import { MatrixColorSelector } from '@/components/profile/MatrixColorSelector'
import { authFetch, logoutAppSession } from '@/lib/auth/client'
import { useSiweSession } from '@/lib/auth/use-siwe-session'
import { useWallet } from '@/lib/wallet'
import type { AppTheme } from '@/lib/accent-color'
import { useUIStore } from '@/lib/store'
import { cn } from '@/lib/utils'

type AcademyAccountSummary = {
  email: string
  name: string | null
  avatarUrl: string | null
}

type AcademyWallet = {
  id: string
  address: string
  label: string | null
  isPrimary: boolean
}

type AcademyPurchase = {
  orderId: string
  status: string
  createdAt: string
  total: string
  currency: string
  items: Array<{
    description: string
    quantity: number
    total: string
    currency: string
  }>
  paymentProvider: string | null
  receiptAvailable: boolean
}

type AcademyAccountPayload = {
  account: AcademyAccountSummary
  wallets: AcademyWallet[]
  sessionEoa: string | null
  purchases: AcademyPurchase[]
}

const THEME_OPTIONS: { value: AppTheme; label: string }[] = [
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Oscuro' },
  { value: 'matrix', label: 'Matrix' },
]

const STATUS_LABELS: Record<string, string> = {
  paid: 'Pagado',
  fulfilled: 'Completado',
}

function formatDate(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('es-MX', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

function formatMoney(amount: string, currency: string): string {
  const numeric = Number(amount)
  if (!Number.isFinite(numeric)) return `${currency} ${amount}`
  try {
    return new Intl.NumberFormat('es-MX', {
      style: 'currency',
      currency,
    }).format(numeric)
  } catch {
    return `${currency} ${amount}`
  }
}

function WalletBadge({
  children,
  tone = 'default',
}: {
  children: ReactNode
  tone?: 'default' | 'primary' | 'current'
}) {
  return (
    <span
      className={cn(
        'rounded-full border px-2 py-0.5 text-[10px] font-medium',
        tone === 'current'
          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
          : tone === 'primary'
            ? 'border-primary/30 bg-primary/10 text-foreground'
            : 'border-border bg-foreground/5 text-muted-foreground'
      )}
    >
      {children}
    </span>
  )
}

function AccountFrame({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
      <GradientText as="h1" className="text-3xl font-bold sm:text-4xl">
        Mi cuenta
      </GradientText>
      <div className="mt-8 space-y-6">{children}</div>
    </div>
  )
}

export default function AcademyAccountPage() {
  const { ready, authenticated, login, logout } = useWallet()
  const { sessionState, signing, signError, signIn, isSessionReady, sessionUserId } =
    useSiweSession()
  const { theme, setTheme } = useUIStore()
  const openLoginModal = useUIStore((state) => state.openLoginModal)
  const autoOpenedLoginRef = useRef(false)

  const [account, setAccount] = useState<AcademyAccountPayload | null>(null)
  const [name, setName] = useState('')
  const [loading, setLoading] = useState(false)
  const [accountMissing, setAccountMissing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [savingName, setSavingName] = useState(false)
  const [uploadingAvatar, setUploadingAvatar] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [avatarVersion, setAvatarVersion] = useState(0)
  const [avatarFailed, setAvatarFailed] = useState(false)
  const [selectedPurchase, setSelectedPurchase] = useState<AcademyPurchase | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const loadAccount = useCallback(async () => {
    setLoading(true)
    setError(null)
    setAccountMissing(false)

    try {
      const response = await authFetch('/api/academy/account')
      if (response.status === 401 || response.status === 404) {
        setAccount(null)
        setAccountMissing(true)
        return
      }

      const body = (await response.json().catch(() => ({}))) as
        | AcademyAccountPayload
        | { error?: string }
      if (!response.ok) {
        throw new Error(
          'error' in body && body.error
            ? body.error
            : 'No se pudo cargar tu cuenta de Academia.'
        )
      }

      const payload = body as AcademyAccountPayload
      setAccount(payload)
      setAvatarFailed(false)
      setName(payload.account.name ?? '')
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : 'No se pudo cargar tu cuenta de Academia.'
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (isSessionReady) void loadAccount()
  }, [isSessionReady, loadAccount, sessionUserId])

  // "Mi cuenta" without a session opens the shared authentication modal
  // directly instead of showing a dead-end sign-in card.
  useEffect(() => {
    if (!ready) return
    if (authenticated) {
      autoOpenedLoginRef.current = false
      return
    }
    if (sessionState !== 'no_wallet' || autoOpenedLoginRef.current) return
    autoOpenedLoginRef.current = true
    void openLoginModal('academia-mi-cuenta').catch(() => undefined)
  }, [ready, authenticated, sessionState, openLoginModal])

  const logoutAndGoHome = async () => {
    await logoutAppSession().catch(() => undefined)
    await logout().catch(() => undefined)
    window.location.replace('/')
  }

  const handleLogout = async () => {
    setSigningOut(true)
    try {
      await logoutAndGoHome()
    } finally {
      setSigningOut(false)
    }
  }

  const handleNameSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) {
      setError('Escribe tu nombre.')
      return
    }

    setSavingName(true)
    setError(null)
    setNotice(null)

    try {
      const response = await authFetch('/api/academy/account', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: trimmed }),
      })
      const body = (await response.json().catch(() => ({}))) as
        | { account: AcademyAccountSummary }
        | { error?: string }
      if (!response.ok) {
        throw new Error(
          'error' in body && body.error ? body.error : 'No se pudo guardar el nombre.'
        )
      }

      const updated = (body as { account: AcademyAccountSummary }).account
      setAccount((current) => (current ? { ...current, account: updated } : current))
      setName(updated.name ?? trimmed)
      setNotice('Nombre actualizado.')
    } catch (saveError) {
      setError(
        saveError instanceof Error ? saveError.message : 'No se pudo guardar el nombre.'
      )
    } finally {
      setSavingName(false)
    }
  }

  const handleAvatarChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    setUploadingAvatar(true)
    setError(null)
    setNotice(null)

    try {
      const formData = new FormData()
      formData.append('file', file)

      const response = await authFetch('/api/academy/account/avatar', {
        method: 'POST',
        body: formData,
      })
      const body = (await response.json().catch(() => ({}))) as
        | { account: AcademyAccountSummary }
        | { error?: string }
      if (!response.ok) {
        throw new Error(
          'error' in body && body.error ? body.error : 'No se pudo guardar la foto de perfil.'
        )
      }

      const updated = (body as { account: AcademyAccountSummary }).account
      setAccount((current) => (current ? { ...current, account: updated } : current))
      setAvatarFailed(false)
      setAvatarVersion((version) => version + 1)
      setNotice('Foto de perfil actualizada.')
    } catch (uploadError) {
      setError(
        uploadError instanceof Error
          ? uploadError.message
          : 'No se pudo actualizar la foto de perfil.'
      )
    } finally {
      setUploadingAvatar(false)
    }
  }

  if (!ready || sessionState === 'loading') {
    return (
      <AccountFrame>
        <p className="text-sm text-muted-foreground">Cargando tu cuenta…</p>
      </AccountFrame>
    )
  }

  if (!authenticated) {
    return (
      <AccountFrame>
        <GlassCard className="p-6 sm:p-8">
          <p className="text-sm text-muted-foreground sm:text-base">
            Inicia sesión para ver tu cuenta de Academia.
          </p>
          <div className="mt-5">
            <CTAButton type="button" onClick={() => void login().catch(() => undefined)} disabled={!ready}>
              Iniciar sesión
            </CTAButton>
          </div>
        </GlassCard>
      </AccountFrame>
    )
  }

  if (!isSessionReady) {
    return (
      <AccountFrame>
        <GlassCard className="p-6 sm:p-8">
          <p className="text-sm text-muted-foreground sm:text-base">
            Confirma tu sesión para continuar.
          </p>
          {signError ? (
            <p className="mt-3 text-sm text-red-400" role="alert">
              {signError}
            </p>
          ) : null}
          <div className="mt-5">
            <CTAButton type="button" onClick={() => void signIn()} disabled={signing}>
              {signing ? 'Firmando…' : 'Firmar sesión'}
            </CTAButton>
          </div>
          <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
            Se abrirá la ventana de firma de tu wallet. Si usas Human Tech/WaaP, puede quedar
            detrás del navegador; en MetaMask, abre la extensión y acepta la solicitud.
          </p>
        </GlassCard>
      </AccountFrame>
    )
  }

  if (loading) {
    return (
      <AccountFrame>
        <p className="text-sm text-muted-foreground">Cargando tu cuenta…</p>
      </AccountFrame>
    )
  }

  if (accountMissing) {
    return (
      <AccountFrame>
        <GlassCard className="p-6 sm:p-8">
          <p className="text-sm text-muted-foreground sm:text-base">
            No pudimos cargar tu cuenta de Academia. Intenta de nuevo; si el problema
            continúa, inicia sesión con otra cuenta.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <CTAButton type="button" onClick={() => void loadAccount()}>
              Reintentar
            </CTAButton>
            <CTAButton
              type="button"
              variant="secondary"
              onClick={() => void logoutAndGoHome()}
            >
              Iniciar sesión con otra cuenta
            </CTAButton>
            <CTAButton type="button" variant="secondary" asChild>
              <Link href="/academia">Explorar cursos</Link>
            </CTAButton>
          </div>
        </GlassCard>
      </AccountFrame>
    )
  }

  if (!account) {
    return (
      <AccountFrame>
        {error ? (
          <p className="text-sm text-red-400" role="alert">
            {error}
          </p>
        ) : null}
        <CTAButton type="button" variant="secondary" onClick={() => void loadAccount()}>
          Reintentar
        </CTAButton>
      </AccountFrame>
    )
  }

  const displayName = account.account.name || account.account.email
  const initial = displayName.trim().charAt(0).toUpperCase() || 'A'
  const avatarSrc = account.account.avatarUrl
    ? avatarVersion > 0
      ? `${account.account.avatarUrl}${account.account.avatarUrl.includes('?') ? '&' : '?'}v=${avatarVersion}`
      : account.account.avatarUrl
    : null
  const nameChanged = name.trim() !== (account.account.name ?? '')
  const wallets = account.wallets ?? []

  return (
    <>
      <style>{`
        @media print {
          body * { visibility: hidden !important; }
          .academy-receipt, .academy-receipt * { visibility: visible !important; }
          .academy-receipt {
            position: fixed !important;
            inset: 0 !important;
            margin: 0 !important;
            max-height: none !important;
            max-width: none !important;
            overflow: visible !important;
            border: 0 !important;
            border-radius: 0 !important;
            box-shadow: none !important;
            padding: 24px !important;
            background: #ffffff !important;
            color: #111111 !important;
          }
          .academy-receipt .text-foreground,
          .academy-receipt .text-muted-foreground {
            color: #111111 !important;
          }
        }
      `}</style>
      <AccountFrame>
        {error ? (
          <p className="rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-400" role="alert">
            {error}
          </p>
        ) : null}
        {notice ? (
          <p className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300" role="status">
            {notice}
          </p>
        ) : null}

        <GlassCard className="p-6 sm:p-8">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
            <div className="flex shrink-0 flex-col items-center gap-3">
              {avatarSrc && !avatarFailed ? (
                <Image
                  src={avatarSrc}
                  alt="Foto de perfil"
                  width={96}
                  height={96}
                  className="h-24 w-24 rounded-full object-cover"
                  onError={() => setAvatarFailed(true)}
                />
              ) : (
                <div
                  className="grid h-24 w-24 place-items-center rounded-full border border-border bg-foreground/5 text-2xl font-semibold text-foreground"
                  aria-label="Foto de perfil pendiente"
                >
                  {initial}
                </div>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="hidden"
                onChange={(event) => void handleAvatarChange(event)}
              />
              <CTAButton
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadingAvatar}
              >
                <Camera className="mr-1.5 h-4 w-4" aria-hidden />
                {uploadingAvatar ? 'Subiendo…' : 'Cambiar foto'}
              </CTAButton>
            </div>

            <div className="min-w-0 flex-1">
              <p className="text-sm text-muted-foreground">Correo electrónico asociado</p>
              <p className="mt-1 truncate text-base font-medium text-foreground">
                {account.account.email}
              </p>

              <form className="mt-6" onSubmit={(event) => void handleNameSubmit(event)}>
                <label
                  htmlFor="academy-account-name"
                  className="block text-sm font-medium text-foreground"
                >
                  Nombre
                </label>
                <div className="mt-2 flex flex-col gap-3 sm:flex-row">
                  <input
                    id="academy-account-name"
                    type="text"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    maxLength={120}
                    autoComplete="name"
                    className="w-full rounded-xl border border-border bg-background/50 px-3 py-2 text-sm text-foreground outline-none transition focus:border-primary/50"
                  />
                  <CTAButton
                    type="submit"
                    size="sm"
                    disabled={savingName || !name.trim() || !nameChanged}
                  >
                    {savingName ? 'Guardando…' : 'Guardar'}
                  </CTAButton>
                </div>
              </form>

              <div className="mt-6 border-t border-border pt-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="flex items-center gap-2 font-heading text-base font-semibold text-foreground">
                      <Wallet className="h-4 w-4 text-muted-foreground" aria-hidden />
                      Wallets conectadas
                    </h2>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Direcciones que pueden iniciar sesión en esta cuenta.
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full border border-border px-2.5 py-1 text-[11px] text-muted-foreground">
                    {wallets.length}
                  </span>
                </div>

                {wallets.length === 0 ? (
                  <p className="mt-3 text-sm text-muted-foreground">
                    No hay wallets conectadas a esta cuenta.
                  </p>
                ) : (
                  <ul className="mt-3 space-y-2">
                    {wallets.map((wallet) => {
                      const isCurrent = Boolean(
                        account.sessionEoa &&
                          wallet.address.toLowerCase() === account.sessionEoa.toLowerCase()
                      )
                      return (
                        <li
                          key={wallet.id}
                          className="rounded-xl border border-border bg-background/40 px-3 py-2.5"
                        >
                          <p className="break-all font-mono text-[11px] leading-5 text-foreground sm:text-xs">
                            {wallet.address}
                          </p>
                          {wallet.isPrimary || isCurrent || wallet.label ? (
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                              {wallet.isPrimary ? (
                                <WalletBadge tone="primary">Principal</WalletBadge>
                              ) : null}
                              {isCurrent ? (
                                <WalletBadge tone="current">Sesión actual</WalletBadge>
                              ) : null}
                              {wallet.label ? <WalletBadge>{wallet.label}</WalletBadge> : null}
                            </div>
                          ) : null}
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </GlassCard>

        <PasskeyManagerPanel />

        <GlassCard className="p-6 sm:p-8">
          <h2 className="font-heading text-xl font-semibold text-foreground">Apariencia</h2>
          <div className="mt-5">
            <p className="text-sm font-medium text-foreground">Tema</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {THEME_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setTheme(option.value)}
                  aria-pressed={theme === option.value}
                  className={cn(
                    'rounded-full border px-4 py-2 text-sm transition',
                    theme === option.value
                      ? 'border-primary/60 bg-primary/10 text-foreground'
                      : 'border-border text-muted-foreground hover:text-foreground'
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-6">
            <MatrixColorSelector />
          </div>
        </GlassCard>

        <GlassCard className="p-6 sm:p-8">
          <h2 className="font-heading text-xl font-semibold text-foreground">Historial de compras</h2>
          {account.purchases.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">
              Aún no tienes compras registradas en esta cuenta.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-border">
              {account.purchases.map((purchase) => (
                <li
                  key={purchase.orderId}
                  className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground">
                      {purchase.items.map((item) => item.description).join(', ') || 'Compra de Academia'}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {formatDate(purchase.createdAt)} · {formatMoney(purchase.total, purchase.currency)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <span className="text-xs text-muted-foreground">
                      {STATUS_LABELS[purchase.status] ?? purchase.status}
                    </span>
                    {purchase.receiptAvailable ? (
                      <CTAButton
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => setSelectedPurchase(purchase)}
                      >
                        Ver recibo
                      </CTAButton>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </GlassCard>

        <div className="flex justify-end">
          <CTAButton
            type="button"
            variant="secondary"
            onClick={() => void handleLogout()}
            disabled={signingOut}
          >
            <LogOut className="mr-2 h-4 w-4" aria-hidden />
            {signingOut ? 'Saliendo…' : 'Cerrar sesión'}
          </CTAButton>
        </div>
      </AccountFrame>

      {selectedPurchase ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Recibo de compra"
        >
          <div className="academy-receipt max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-background p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-heading text-2xl font-bold text-foreground">Recibo</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Pedido {selectedPurchase.orderId}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPurchase(null)}
                className="rounded-lg p-2 text-muted-foreground transition hover:bg-foreground/5 hover:text-foreground print:hidden"
                aria-label="Cerrar recibo"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            </div>

            <div className="mt-5 grid gap-2 text-sm">
              <p className="text-muted-foreground">
                Cuenta: <span className="text-foreground">{account.account.email}</span>
              </p>
              <p className="text-muted-foreground">
                Fecha: <span className="text-foreground">{formatDate(selectedPurchase.createdAt)}</span>
              </p>
              <p className="text-muted-foreground">
                Estado:{' '}
                <span className="text-foreground">
                  {STATUS_LABELS[selectedPurchase.status] ?? selectedPurchase.status}
                </span>
              </p>
            </div>

            <ul className="mt-5 divide-y divide-border border-y border-border">
              {selectedPurchase.items.map((item, index) => (
                <li key={`${selectedPurchase.orderId}-${index}`} className="flex justify-between gap-4 py-3 text-sm">
                  <div>
                    <p className="text-foreground">{item.description}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Cantidad: {item.quantity}
                    </p>
                  </div>
                  <p className="shrink-0 text-foreground">{formatMoney(item.total, item.currency)}</p>
                </li>
              ))}
            </ul>

            <div className="mt-4 flex justify-between gap-4 text-base font-semibold">
              <span className="text-foreground">Total</span>
              <span className="text-foreground">
                {formatMoney(selectedPurchase.total, selectedPurchase.currency)}
              </span>
            </div>

            {selectedPurchase.paymentProvider ? (
              <p className="mt-3 text-xs text-muted-foreground">
                Método de pago: {selectedPurchase.paymentProvider === 'stripe' ? 'Stripe' : selectedPurchase.paymentProvider}
              </p>
            ) : null}

            <div className="mt-6 flex flex-wrap justify-end gap-3 print:hidden">
              <CTAButton
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setSelectedPurchase(null)}
              >
                Cerrar
              </CTAButton>
              <CTAButton type="button" size="sm" onClick={() => window.print()}>
                Imprimir / Guardar PDF
              </CTAButton>
            </div>
          </div>
        </div>
      ) : null}
    </>
  )
}
