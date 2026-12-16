'use client'

import { useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { GraduationCap, LogOut, UserRound } from 'lucide-react'
import { CTAButton } from '@/components/ui/CTAButton'
import { MotusLoginModalHost } from '@/components/auth/MotusLoginModalHost'
import { logoutAppSession } from '@/lib/auth/client'
import { SITE_URL } from '@/lib/constants'
import { useWallet, useWallets } from '@/lib/wallet'

function shortAddress(address: string | null): string | null {
  if (!address) return null
  if (address.length <= 12) return address
  return `${address.slice(0, 6)}…${address.slice(-4)}`
}

function AccountLabel({
  email,
  address,
}: {
  email: string | null
  address: string | null
}) {
  const label = email || shortAddress(address) || 'Cuenta'
  return (
    <span className="inline-flex max-w-[190px] items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-muted-foreground">
      <UserRound className="h-3.5 w-3.5 shrink-0 text-mauve-300" />
      <span className="truncate">{label}</span>
    </span>
  )
}

/**
 * Standalone Academia chrome: brand, catalog, my courses, account and
 * login/logout. Never renders the Hub sidebar/topbar or product CTAs.
 */
export function AcademyShell({ children }: { children: React.ReactNode }) {
  const { ready, authenticated, user, login, logout } = useWallet()
  const { wallets } = useWallets()
  const [signingOut, setSigningOut] = useState(false)

  const email = user?.email?.address || user?.google?.email || null
  const address = user?.wallet?.address || wallets[0]?.address || null

  const handleLogout = async () => {
    setSigningOut(true)
    try {
      await logoutAppSession().catch(() => undefined)
      await logout().catch(() => undefined)
    } finally {
      setSigningOut(false)
    }
  }

  const legalBase = SITE_URL.replace(/\/$/, '')

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-40 border-b border-white/10 bg-background/85 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link href="/academia" className="flex min-w-0 items-center gap-2">
            <Image
              src="/logo.svg"
              alt="MotusDAO"
              width={32}
              height={32}
              className="h-8 w-8 shrink-0 object-contain"
            />
            <span className="truncate font-heading text-base font-bold gradient-text sm:text-lg">
              Academia MotusDAO
            </span>
          </Link>

          <div className="flex flex-1 items-center justify-end gap-2 sm:gap-3">
            <nav aria-label="Navegación de Academia" className="flex items-center gap-1 sm:gap-2">
              <Link
                href="/academia"
                className="rounded-lg px-2.5 py-1.5 text-sm text-muted-foreground transition hover:bg-white/5 hover:text-foreground"
              >
                Catálogo
              </Link>
              <Link
                href="/academia#mis-cursos"
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm text-muted-foreground transition hover:bg-white/5 hover:text-foreground"
              >
                <GraduationCap className="h-4 w-4" />
                Mis cursos
              </Link>
            </nav>

            {authenticated ? (
              <div className="flex items-center gap-2">
                <AccountLabel email={email} address={address} />
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  disabled={signingOut}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-muted-foreground transition hover:bg-white/5 hover:text-foreground disabled:opacity-50"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{signingOut ? 'Saliendo…' : 'Salir'}</span>
                </button>
              </div>
            ) : (
              <CTAButton
                type="button"
                size="sm"
                onClick={() => void login()}
                disabled={!ready}
              >
                {ready ? 'Iniciar sesión' : 'Cargando…'}
              </CTAButton>
            )}
          </div>
        </div>
      </header>

      <main className="min-h-[60vh]">{children}</main>

      <footer className="border-t border-white/10 py-6">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-2 px-4 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>
            Academia MotusDAO · Educación continua. No sustituye tu cédula
            profesional ni tu juicio clínico.
          </p>
          <div className="flex gap-3">
            <a
              href={`${legalBase}/terms`}
              className="underline-offset-2 hover:text-foreground hover:underline"
            >
              Términos
            </a>
            <a
              href={`${legalBase}/privacy`}
              className="underline-offset-2 hover:text-foreground hover:underline"
            >
              Privacidad
            </a>
          </div>
        </div>
      </footer>

      <MotusLoginModalHost />
    </div>
  )
}
