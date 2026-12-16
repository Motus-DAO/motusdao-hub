'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  BookOpen,
  Globe,
  GraduationCap,
  Library,
  LogOut,
  Menu,
  UserRound,
  X,
} from 'lucide-react'
import { CTAButton } from '@/components/ui/CTAButton'
import { MotusLoginModalHost } from '@/components/auth/MotusLoginModalHost'
import { logoutAppSession } from '@/lib/auth/client'
import { SITE_URL } from '@/lib/constants'
import { useWallet } from '@/lib/wallet'
import { cn } from '@/lib/utils'

type AcademyNavItem = {
  label: string
  href: string
  icon: typeof BookOpen
  external?: boolean
  active: 'catalog' | 'courses' | 'profile' | 'external'
}

const ACADEMY_NAV: AcademyNavItem[] = [
  {
    label: 'Mis cursos',
    href: '/academia#mis-cursos',
    icon: GraduationCap,
    active: 'courses',
  },
  {
    label: 'Catálogo',
    href: '/academia',
    icon: BookOpen,
    active: 'catalog',
  },
  {
    label: 'Biblioteca',
    href: 'https://metaverso.motusdao.org/~/motusdao/biblioteca.wam',
    icon: Library,
    external: true,
    active: 'external',
  },
  {
    label: 'Metaverso',
    href: 'https://metaverso.motusdao.org',
    icon: Globe,
    external: true,
    active: 'external',
  },
  {
    label: 'Perfil',
    href: '/academia/mi-cuenta',
    icon: UserRound,
    active: 'profile',
  },
]

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/academia" className="flex min-w-0 items-center gap-2">
      <Image
        src="/logo.svg"
        alt="MotusDAO"
        width={32}
        height={32}
        className="h-8 w-8 shrink-0 object-contain"
      />
      <span
        className={cn(
          'truncate font-heading font-bold gradient-text',
          compact ? 'text-base' : 'text-lg'
        )}
      >
        Academia MotusDAO
      </span>
    </Link>
  )
}

/**
 * Standalone Academia chrome: brand, sidebar navigation, account and
 * login/logout. Never renders the Hub sidebar/topbar or product CTAs.
 */
export function AcademyShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const { ready, authenticated, login, logout } = useWallet()
  const [signingOut, setSigningOut] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true)
  const [hash, setHash] = useState('')

  useEffect(() => {
    const syncHash = () => setHash(window.location.hash)
    syncHash()
    window.addEventListener('hashchange', syncHash)
    return () => window.removeEventListener('hashchange', syncHash)
  }, [pathname])

  useEffect(() => {
    setSidebarOpen(false)
  }, [pathname])

  const handleLogout = async () => {
    setSigningOut(true)
    try {
      await logoutAppSession().catch(() => undefined)
      await logout().catch(() => undefined)
      window.location.replace('/')
    } finally {
      setSigningOut(false)
    }
  }

  const isActive = (item: AcademyNavItem): boolean => {
    if (item.active === 'courses') {
      return pathname === '/academia' && hash === '#mis-cursos'
    }
    if (item.active === 'catalog') {
      if (pathname === '/academia') return hash !== '#mis-cursos'
      return pathname.startsWith('/academia/') && !pathname.startsWith('/academia/mi-cuenta')
    }
    if (item.active === 'profile') {
      return pathname === '/academia/mi-cuenta' || pathname.startsWith('/academia/mi-cuenta/')
    }
    return false
  }

  const closeSidebar = () => setSidebarOpen(false)
  const legalBase = SITE_URL.replace(/\/$/, '')

  return (
    <div className="min-h-screen bg-background">
      {sidebarOpen ? (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm lg:hidden"
          onClick={closeSidebar}
          aria-hidden="true"
        />
      ) : null}

      <aside
        id="academia-sidebar"
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-64 max-w-[85vw] flex-col overflow-hidden border-r border-white/10 bg-background/95 backdrop-blur-xl transition-transform duration-300 ease-in-out',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full',
          desktopSidebarOpen ? 'lg:translate-x-0' : 'lg:-translate-x-full'
        )}
        aria-label="Navegación de Academia"
      >
        <div className="flex items-center justify-between gap-3 border-b border-white/10 p-4">
          <Brand />
          <button
            type="button"
            onClick={closeSidebar}
            className="shrink-0 rounded-lg p-2 text-muted-foreground transition hover:bg-foreground/5 hover:text-foreground lg:hidden"
            aria-label="Cerrar menú"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3" aria-label="Secciones de Academia">
          <div className="space-y-1">
            {ACADEMY_NAV.map((item) => {
              const Icon = item.icon
              const active = isActive(item)
              const className = cn(
                'group flex items-center gap-3 rounded-xl border px-3 py-2.5 text-sm transition',
                active
                  ? 'border-mauve-500/30 bg-mauve-500/15 text-mauve-700 dark:text-mauve-300'
                  : 'border-transparent text-muted-foreground hover:bg-foreground/5 hover:text-foreground'
              )

              if (item.external) {
                return (
                  <a
                    key={item.label}
                    href={item.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={className}
                    onClick={closeSidebar}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden />
                    <span className="font-medium">{item.label}</span>
                  </a>
                )
              }

              return (
                <Link
                  key={item.label}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={className}
                  onClick={closeSidebar}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden />
                  <span className="font-medium">{item.label}</span>
                </Link>
              )
            })}
          </div>
        </nav>

        <div className="border-t border-white/10 p-4">
          {authenticated ? (
            <button
              type="button"
              onClick={() => {
                closeSidebar()
                void handleLogout()
              }}
              disabled={signingOut}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 px-3 py-2 text-sm text-muted-foreground transition hover:bg-foreground/5 hover:text-foreground disabled:opacity-50"
            >
              <LogOut className="h-4 w-4" aria-hidden />
              {signingOut ? 'Saliendo…' : 'Cerrar sesión'}
            </button>
          ) : (
            <CTAButton
              type="button"
              size="sm"
              className="w-full"
              onClick={() => {
                closeSidebar()
                void login().catch(() => undefined)
              }}
              disabled={!ready}
            >
              {ready ? 'Iniciar sesión' : 'Cargando…'}
            </CTAButton>
          )}
        </div>
      </aside>

      <div
        className={cn(
          'transition-[padding] duration-300 ease-in-out',
          desktopSidebarOpen ? 'lg:pl-64' : 'lg:pl-0'
        )}
      >
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-white/10 bg-background/85 px-4 py-3 backdrop-blur-xl lg:hidden">
          <Brand compact />
          <button
            type="button"
            onClick={() => setSidebarOpen((open) => !open)}
            className="shrink-0 rounded-lg p-2 text-muted-foreground transition hover:bg-foreground/5 hover:text-foreground"
            aria-label={sidebarOpen ? 'Cerrar menú' : 'Abrir menú'}
            aria-controls="academia-sidebar"
            aria-expanded={sidebarOpen}
          >
            <Menu className="h-5 w-5" aria-hidden />
          </button>
        </header>

        <header className="sticky top-0 z-30 hidden items-center gap-3 border-b border-white/10 bg-background/85 px-4 py-2.5 backdrop-blur-xl lg:flex">
          <button
            type="button"
            onClick={() => setDesktopSidebarOpen((open) => !open)}
            className="shrink-0 rounded-lg p-2 text-muted-foreground transition hover:bg-foreground/5 hover:text-foreground"
            aria-label={desktopSidebarOpen ? 'Cerrar menú' : 'Abrir menú'}
            aria-controls="academia-sidebar"
            aria-expanded={desktopSidebarOpen}
          >
            <Menu className="h-5 w-5" aria-hidden />
          </button>
          <span className="font-heading text-sm font-semibold text-muted-foreground">
            Navegación
          </span>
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
      </div>

      <MotusLoginModalHost />
    </div>
  )
}
