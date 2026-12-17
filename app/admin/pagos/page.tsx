'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { motion } from 'framer-motion'
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  GraduationCap,
  Loader2,
  RefreshCw,
  Search,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react'
import { GlassCard } from '@/components/ui/GlassCard'
import { GradientText } from '@/components/ui/GradientText'
import { authFetch } from '@/lib/auth/client'
import type {
  AcademyPaymentAccess,
  AcademyPaymentRow,
  AcademyPaymentSummary,
} from '@/lib/admin/academy-payments'

type CourseOption = { id: string; title: string; slug: string }

type PaymentsResponse = {
  rows: AcademyPaymentRow[]
  summary: AcademyPaymentSummary
  courses: CourseOption[]
  pagination: { page: number; limit: number; total: number; totalPages: number }
}

const STATUS_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'all', label: 'Todos los estados' },
  { value: 'active', label: 'Acceso activo' },
  { value: 'expired', label: 'Vencidas' },
  { value: 'missing', label: 'Pagado sin acceso' },
]

function formatMoney(amount: string | null, currency: string | null): string {
  if (amount == null || !currency) return '—'
  const value = Number(amount)
  if (!Number.isFinite(value)) return '—'
  try {
    return new Intl.NumberFormat('es-MX', {
      style: 'currency',
      currency,
      currencyDisplay: 'code',
      maximumFractionDigits: 2,
    }).format(value)
  } catch {
    return `${value.toFixed(2)} ${currency}`
  }
}

function formatDate(value: string | null): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('es-MX', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date)
}

function truncate(value: string, start = 6, end = 4): string {
  if (value.length <= start + end + 1) return value
  return `${value.slice(0, start)}…${value.slice(-end)}`
}

function accessBadge(access: AcademyPaymentAccess) {
  if (access === 'active') {
    return {
      label: 'Activa',
      className: 'border-green-400/30 bg-green-500/15 text-green-300',
      Icon: CheckCircle2,
    }
  }
  if (access === 'expired') {
    return {
      label: 'Vencida',
      className: 'border-amber-400/30 bg-amber-500/15 text-amber-200',
      Icon: AlertTriangle,
    }
  }
  return {
    label: 'Pagado sin acceso',
    className: 'border-red-400/30 bg-red-500/15 text-red-300',
    Icon: XCircle,
  }
}

function SummaryCard({
  label,
  value,
  hint,
  icon: Icon,
}: {
  label: string
  value: string | number
  hint?: string
  icon: typeof Users
}) {
  return (
    <GlassCard className="min-w-0 p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {label}
          </p>
          <p className="mt-1 break-words text-xl font-bold sm:text-2xl">{value}</p>
          {hint ? <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p> : null}
        </div>
        <Icon className="h-6 w-6 shrink-0 text-mauve-400" />
      </div>
    </GlassCard>
  )
}

export default function AdminAcademyPaymentsPage() {
  const [data, setData] = useState<PaymentsResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('all')
  const [courseId, setCourseId] = useState('')
  const [page, setPage] = useState(1)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim())
      setPage(1)
    }, 300)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  const load = useCallback(
    async (signal: AbortSignal) => {
      setLoading(true)
      setError(null)
      try {
        const params = new URLSearchParams({ status, page: String(page), limit: '25' })
        if (search) params.set('search', search)
        if (courseId) params.set('courseId', courseId)

        const response = await authFetch(`/api/admin/academy/payments?${params.toString()}`, {
          signal,
        })
        if (!response.ok) {
          const body = (await response.json().catch(() => ({}))) as { error?: string }
          throw new Error(body.error || `No se pudieron cargar los pagos (${response.status})`)
        }
        const body = (await response.json()) as PaymentsResponse
        if (!signal.aborted) setData(body)
      } catch (loadError) {
        if (signal.aborted) return
        setError(
          loadError instanceof Error
            ? loadError.message
            : 'No se pudieron cargar los pagos de Academia'
        )
      } finally {
        if (!signal.aborted) setLoading(false)
      }
    },
    [courseId, page, search, status]
  )

  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal)
    return () => controller.abort()
  }, [load, reloadKey])

  const summary = data?.summary
  const rows = data?.rows ?? []
  const courses = data?.courses ?? []
  const pagination = data?.pagination

  const revenueLabel = useMemo(() => {
    if (!summary || summary.revenue.length === 0) return '—'
    return summary.revenue
      .map((entry) => formatMoney(String(entry.amount), entry.currency))
      .join(' · ')
  }, [summary])

  return (
    <div className="space-y-6">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"
      >
        <div>
          <GradientText as="h1" className="text-3xl font-bold sm:text-4xl">
            Pagos de Academia
          </GradientText>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Personas que compraron un curso o membresía, monto cobrado, estado del acceso y
            suscripción de Stripe. Incluye cobros sin inscripción para detectar fallos de
            activación.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setReloadKey((key) => key + 1)}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-sm font-medium transition hover:bg-white/10 disabled:opacity-50"
        >
          <RefreshCw className={loading ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} />
          Actualizar
        </button>
      </motion.div>

      <div className="grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-4">
        <SummaryCard
          label="Personas que pagaron"
          value={summary?.paidBuyers ?? '—'}
          hint="Cuentas únicas con compra"
          icon={Users}
        />
        <SummaryCard
          label="Compras / accesos"
          value={summary?.paidEnrollments ?? '—'}
          hint={`${summary?.active ?? 0} activa${summary?.active === 1 ? '' : 's'} · ${summary?.expired ?? 0} vencida${summary?.expired === 1 ? '' : 's'}`}
          icon={GraduationCap}
        />
        <SummaryCard
          label="Pagado sin acceso"
          value={summary?.missing ?? '—'}
          hint="Requiere revisión de soporte"
          icon={AlertTriangle}
        />
        <SummaryCard
          label="Ingresos registrados"
          value={revenueLabel}
          hint="Monto del checkout (no renovaciones)"
          icon={CreditCard}
        />
      </div>

      <GlassCard className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-white/10 p-4 sm:flex-row sm:items-center">
          <label className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Buscar por nombre, correo, wallet, curso o suscripción"
              className="w-full rounded-xl border border-white/10 bg-white/5 py-2 pl-9 pr-3 text-sm outline-none transition focus:border-mauve-400/50"
            />
          </label>
          <select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value)
              setPage(1)
            }}
            className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none focus:border-mauve-400/50"
            aria-label="Filtrar por estado"
          >
            {STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <select
            value={courseId}
            onChange={(event) => {
              setCourseId(event.target.value)
              setPage(1)
            }}
            className="max-w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none focus:border-mauve-400/50 sm:max-w-[16rem]"
            aria-label="Filtrar por curso"
          >
            <option value="">Todos los cursos</option>
            {courses.map((course) => (
              <option key={course.id} value={course.id}>
                {course.title}
              </option>
            ))}
          </select>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 p-12 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Cargando pagos…
          </div>
        ) : error ? (
          <div className="p-8 text-center">
            <p className="text-sm text-red-300">{error}</p>
            <button
              type="button"
              onClick={() => setReloadKey((key) => key + 1)}
              className="mt-3 rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-sm transition hover:bg-white/10"
            >
              Reintentar
            </button>
          </div>
        ) : rows.length === 0 ? (
          <div className="p-10 text-center">
            <GraduationCap className="mx-auto mb-3 h-10 w-10 text-mauve-400" />
            <p className="font-medium">Todavía no hay pagos que coincidan</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {search || status !== 'all' || courseId
                ? 'Prueba con otro filtro o limpia la búsqueda.'
                : 'Cuando alguien compre un curso o membresía aparecerá aquí.'}
            </p>
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead className="bg-white/5 text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-medium">Persona</th>
                    <th className="px-4 py-3 font-medium">Curso</th>
                    <th className="px-4 py-3 font-medium">Estado</th>
                    <th className="px-4 py-3 font-medium">Monto</th>
                    <th className="px-4 py-3 font-medium">Compra</th>
                    <th className="px-4 py-3 font-medium">Acceso hasta</th>
                    <th className="px-4 py-3 font-medium">Stripe / Orden</th>
                    <th className="px-4 py-3 font-medium">Progreso</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {rows.map((row) => {
                    const badge = accessBadge(row.access)
                    return (
                      <tr key={row.key} className="align-top transition-colors hover:bg-white/5">
                        <td className="px-4 py-3">
                          <p className="font-medium">{row.userName ?? 'Sin perfil'}</p>
                          <p className="break-all text-xs text-muted-foreground">{row.email}</p>
                          {row.eoaAddress ? (
                            <p
                              className="mt-0.5 flex items-center gap-1 font-mono text-[11px] text-muted-foreground/80"
                              title={row.eoaAddress}
                            >
                              <Wallet className="h-3 w-3" />
                              {truncate(row.eoaAddress)}
                            </p>
                          ) : (
                            <p className="mt-0.5 text-[11px] text-muted-foreground/80">
                              Compra de invitado sin cuenta todavía
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium">{row.courseTitle}</p>
                          <p className="text-xs text-muted-foreground">
                            {row.billingInterval === 'monthly' ? 'Mensual' : 'Pago único'}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${badge.className}`}
                          >
                            <badge.Icon className="h-3 w-3" />
                            {badge.label}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium">
                            {formatMoney(row.amount, row.currency)}
                          </p>
                          {row.provider === 'none' ? (
                            <p className="text-[11px] text-muted-foreground">Sin cobro (QA/admin)</p>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">
                          {formatDate(row.purchasedAt)}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">
                          {row.accessExpiresAt ? formatDate(row.accessExpiresAt) : '—'}
                        </td>
                        <td className="px-4 py-3">
                          {row.stripeSubscriptionId ? (
                            <p className="font-mono text-[11px]" title={row.stripeSubscriptionId}>
                              {truncate(row.stripeSubscriptionId, 8, 4)}
                            </p>
                          ) : row.orderId ? (
                            <p className="font-mono text-[11px]" title={row.orderId}>
                              {truncate(row.orderId, 8, 4)}
                            </p>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                          {row.orderStatus ? (
                            <p className="text-[11px] text-muted-foreground">{row.orderStatus}</p>
                          ) : null}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-white/10">
                              <div
                                className="h-full rounded-full bg-mauve-400"
                                style={{ width: `${Math.min(100, Math.max(0, row.progress))}%` }}
                              />
                            </div>
                            <span className="text-xs text-muted-foreground">{row.progress}%</span>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            <div className="divide-y divide-white/5 md:hidden">
              {rows.map((row) => {
                const badge = accessBadge(row.access)
                return (
                  <div key={row.key} className="space-y-2 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{row.userName ?? 'Sin perfil'}</p>
                        <p className="break-all text-xs text-muted-foreground">{row.email}</p>
                      </div>
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${badge.className}`}
                      >
                        <badge.Icon className="h-3 w-3" />
                        {badge.label}
                      </span>
                    </div>
                    <div className="flex items-start justify-between gap-3 text-sm">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{row.courseTitle}</p>
                        <p className="text-xs text-muted-foreground">
                          {row.billingInterval === 'monthly' ? 'Mensual' : 'Pago único'} ·{' '}
                          {formatDate(row.purchasedAt)}
                        </p>
                      </div>
                      <p className="shrink-0 font-medium">
                        {formatMoney(row.amount, row.currency)}
                      </p>
                    </div>
                    <p className="font-mono text-[11px] text-muted-foreground" title={row.eoaAddress}>
                      {row.eoaAddress ? truncate(row.eoaAddress) : 'Compra de invitado sin cuenta todavía'}
                    </p>
                  </div>
                )
              })}
            </div>

            {pagination && pagination.totalPages > 1 ? (
              <div className="flex items-center justify-between gap-3 border-t border-white/10 p-4 text-sm">
                <p className="text-muted-foreground">
                  {pagination.total} resultado{pagination.total === 1 ? '' : 's'} · página{' '}
                  {pagination.page} de {pagination.totalPages}
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setPage((current) => Math.max(1, current - 1))}
                    disabled={pagination.page <= 1}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-3 py-1.5 transition hover:bg-white/5 disabled:opacity-40"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    Anterior
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPage((current) => Math.min(pagination.totalPages, current + 1))
                    }
                    disabled={pagination.page >= pagination.totalPages}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-3 py-1.5 transition hover:bg-white/5 disabled:opacity-40"
                  >
                    Siguiente
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ) : null}
          </>
        )}
      </GlassCard>

      <p className="text-xs text-muted-foreground">
        ¿Un cobro sin acceso? Revisa el curso y, si hace falta, confirma el pago desde{' '}
        <Link href="/academia" className="underline underline-offset-2">
          Academia
        </Link>{' '}
        con el enlace de Stripe del cliente. Los comps de QA/admin aparecen como «Sin cobro».
      </p>
    </div>
  )
}
