'use client'

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { useUIStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import { MottyWidget } from '@/components/motty/MottyWidget'
import { MotusLoginModalHost } from '@/components/auth/MotusLoginModalHost'
import { FoundingWaitlistModalHost } from '@/components/founding/FoundingWaitlistModalHost'
import { PwaInstallHint } from '@/components/funnel/PwaInstallHint'
import { ActiveRoleSync } from '@/components/auth/ActiveRoleSync'
import { SidebarWrapper } from './SidebarWrapper'
import { Topbar } from './Topbar'
import { Footer } from './Footer'

const MOBILE_BREAKPOINT = 1024

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const { sidebarOpen, setSidebarOpen } = useUIStore()
  const isAcademyRoute =
    pathname === '/academia' || pathname.startsWith('/academia/')
  const roleSwitcherEnabled =
    process.env.NODE_ENV !== 'production' &&
    process.env.NEXT_PUBLIC_ROLE_SWITCHER === 'true'

  useEffect(() => {
    const mediaQuery = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`)

    const handleChange = (query: MediaQueryList | MediaQueryListEvent) => {
      if (query.matches) {
        setSidebarOpen(false)
      }
    }

    handleChange(mediaQuery)
    mediaQuery.addEventListener('change', handleChange)
    return () => mediaQuery.removeEventListener('change', handleChange)
  }, [setSidebarOpen])

  // While the mobile drawer is open, stop the main column from stealing vertical scroll.
  useEffect(() => {
    const mediaQuery = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`)
    if (!sidebarOpen || !mediaQuery.matches) return

    const scrollRoot = document.querySelector('[data-app-shell-scroll]')
    if (!(scrollRoot instanceof HTMLElement)) return

    const previousOverflow = scrollRoot.style.overflow
    scrollRoot.style.overflow = 'hidden'
    return () => {
      scrollRoot.style.overflow = previousOverflow
    }
  }, [sidebarOpen])

  if (isAcademyRoute) {
    // Academia has its own layout (components/academy/AcademyShell).
    return <>{children}</>
  }

  return (
    <div className="min-h-screen bg-background overflow-x-hidden">
      <ActiveRoleSync />
      <div className="flex min-h-screen max-w-full">
        <SidebarWrapper />
        <div
          data-app-shell-scroll
          className={cn(
            'flex flex-1 flex-col min-h-screen overflow-y-auto overflow-x-hidden relative z-10',
            'transition-[margin] duration-300 ease-in-out',
            sidebarOpen ? 'lg:ml-64' : 'lg:ml-0'
          )}
        >
          <Topbar />
          <main className="app-main-offset flex-1 max-w-full overflow-x-hidden pb-[env(safe-area-inset-bottom)]">
            {roleSwitcherEnabled && (
              <div
                role="status"
                className="mx-auto mb-2 max-w-4xl rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-center text-xs text-amber-200"
              >
                <strong>Modo prueba:</strong> el cambio de rol es local y no otorga
                permisos de servidor. No usar en producción.
              </div>
            )}
            {children}
          </main>
          <Footer />
        </div>
      </div>
      {/* Motty FAB — separate from MotusAI; same pattern as academia.motusdao.org */}
      <MottyWidget />
      <MotusLoginModalHost />
      <FoundingWaitlistModalHost />
      <PwaInstallHint />
    </div>
  )
}
