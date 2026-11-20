'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  AlertCircle,
  Calendar,
  Clock,
  Loader2,
  RefreshCw,
  Search,
  Star,
  User,
  Users,
  Video,
} from 'lucide-react'
import { GlassCard } from '@/components/ui/GlassCard'
import { Section } from '@/components/ui/Section'
import { GradientText } from '@/components/ui/GradientText'
import { CTAButton } from '@/components/ui/CTAButton'
import { PatientSharedSummariesPanel } from '@/components/clinical-summary/PatientSharedSummariesPanel'
import { SiweSessionBanner } from '@/components/auth/SiweSessionBanner'
import { authFetch, fetchAppSession } from '@/lib/auth/client'
import { useSiweSession } from '@/lib/auth/use-siwe-session'
import { useWallet } from '@/lib/wallet'
import { buildVideochatUrl } from '@/lib/jitsi'
import {
  filterRosterMatches,
  getRosterPatientName,
  type PsmRosterResponse,
  type RosterActiveMatch,
  type RosterHistoryMatch,
  type RosterStatusFilter,
} from '@/lib/psm/roster-view'

const dateFormatter = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium' })
const ratingFormatter = new Intl.NumberFormat('es-MX', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
})

function formatDate(value?: string | null): string {
  if (!value) return 'Sin fecha'
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? dateFormatter.format(date) : 'Sin fecha'
}

function MetricCard({
  title,
  value,
  detail,
  icon: Icon,
}: {
  title: string
  value: string | number
  detail: string
  icon: typeof Users
}) {
  return (
    <GlassCard className="p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm text-muted-foreground">{title}</p>
          <p className="mt-2 text-2xl font-bold text-mauve-500">{value}</p>
          <p className="mt-1 text-xs text-muted-foreground">{detail}</p>
        </div>
        <div className="rounded-lg bg-mauve-500/10 p-2.5">
          <Icon className="h-5 w-5 text-mauve-400" />
        </div>
      </div>
    </GlassCard>
  )
}

function ActiveMatchCard({ match }: { match: RosterActiveMatch }) {
  const router = useRouter()
  const patientName = getRosterPatientName(match.user)
  const location = [match.user.ciudad, match.user.pais].filter(Boolean).join(', ')

  return (
    <GlassCard className="p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <div className="shrink-0 rounded-full bg-mauve-500/15 p-3">
            <User className="h-5 w-5 text-mauve-400" />
          </div>
          <div className="min-w-0">
            <h3 className="truncate text-lg font-semibold">{patientName}</h3>
            <p className="truncate text-sm text-muted-foreground">
              {match.user.email || 'Sin email registrado'}
            </p>
          </div>
        </div>
        <span className="w-fit rounded-full bg-green-500/20 px-3 py-1 text-xs text-green-400">
          Activo
        </span>
      </div>

      <dl className="mt-5 grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-muted-foreground">Problemática compartida</dt>
          <dd className="mt-1 whitespace-pre-wrap">{match.user.problematica || 'No registrada'}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Tipo de atención</dt>
          <dd className="mt-1">{match.user.tipoAtencion || 'No registrado'}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Ubicación</dt>
          <dd className="mt-1">{location || 'No registrada'}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Emparejado desde</dt>
          <dd className="mt-1">{formatDate(match.matchedAt)}</dd>
        </div>
        {match.user.telefono ? (
          <div>
            <dt className="text-muted-foreground">Teléfono</dt>
            <dd className="mt-1">{match.user.telefono}</dd>
          </div>
        ) : null}
      </dl>

      {match.officeUrl ? (
        <CTAButton
          size="sm"
          className="mt-5 w-full sm:w-auto"
          onClick={() => router.push(buildVideochatUrl(match.officeUrl!))}
        >
          <Video className="mr-2 h-4 w-4" />
          Abrir consultorio
        </CTAButton>
      ) : null}

      <PatientSharedSummariesPanel patientUserId={match.user.id} patientName={patientName} />
    </GlassCard>
  )
}

function HistoryMatchCard({ match }: { match: RosterHistoryMatch }) {
  const statusLabel = match.status === 'paused' ? 'Pausado' : 'Finalizado'
  const statusClass =
    match.status === 'paused'
      ? 'bg-yellow-500/20 text-yellow-400'
      : 'bg-slate-500/20 text-slate-300'

  return (
    <GlassCard className="p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h3 className="font-medium">{getRosterPatientName(match.user)}</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {formatDate(match.matchedAt)} → {formatDate(match.endedAt)}
          </p>
          {match.reason ? (
            <p className="mt-2 text-sm text-muted-foreground">Motivo: {match.reason}</p>
          ) : null}
        </div>
        <span className={`w-fit rounded-full px-3 py-1 text-xs ${statusClass}`}>
          {statusLabel}
        </span>
      </div>
    </GlassCard>
  )
}

export default function MisUsuariosPage() {
  const { ready, login } = useWallet()
  const { isSessionReady, sessionState } = useSiweSession()
  const [data, setData] = useState<PsmRosterResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [searchTerm, setSearchTerm] = useState('')
  const [filterStatus, setFilterStatus] = useState<RosterStatusFilter>('all')

  const loadRoster = useCallback(async (signal?: AbortSignal) => {
    if (!isSessionReady) return
    setLoading(true)
    setError(null)

    try {
      const session = await fetchAppSession()
      if (signal?.aborted) return
      if (!session.authenticated || !session.userId) {
        throw new Error('Tu sesión no está vinculada a una cuenta del Hub. Vuelve a firmar o completa tu registro.')
      }

      const response = await authFetch(`/api/matching/psm/${session.userId}`, { signal })
      const body = (await response.json().catch(() => ({}))) as PsmRosterResponse & {
        error?: string
      }
      if (!response.ok) {
        throw new Error(body.error || 'No se pudieron cargar tus usuarios.')
      }
      if (
        !Array.isArray(body.activeMatches) ||
        !Array.isArray(body.matchHistory) ||
        !body.capacity ||
        !body.metrics
      ) {
        throw new Error('El servidor devolvió una respuesta incompleta. Inténtalo de nuevo.')
      }

      if (!signal?.aborted) setData(body)
    } catch (loadError) {
      if (signal?.aborted) return
      setData(null)
      setError(loadError instanceof Error ? loadError.message : 'Error al cargar tus usuarios.')
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, [isSessionReady])

  useEffect(() => {
    if (!isSessionReady) return
    const controller = new AbortController()
    void loadRoster(controller.signal)
    return () => controller.abort()
  }, [isSessionReady, loadRoster])

  const filteredActive = useMemo(
    () => (data ? filterRosterMatches(data.activeMatches, searchTerm, filterStatus) : []),
    [data, filterStatus, searchTerm]
  )
  const filteredHistory = useMemo(
    () => (data ? filterRosterMatches(data.matchHistory, searchTerm, filterStatus) : []),
    [data, filterStatus, searchTerm]
  )
  const hasVisibleMatches = filteredActive.length + filteredHistory.length > 0
  const hasAnyMatches = Boolean(data && data.activeMatches.length + data.matchHistory.length > 0)

  if (!isSessionReady) {
    return (
      <div className="min-h-screen bg-background">
        <Section>
          <div className="container mx-auto max-w-xl px-4 sm:px-6">
            <GlassCard className="p-8 text-center">
              <Users className="mx-auto mb-4 h-10 w-10 text-mauve-400" />
              <GradientText as="h1" className="text-3xl font-bold">
                Mis usuarios
              </GradientText>
              {sessionState === 'needs_signature' ? (
                <div className="mt-5 space-y-4 text-left">
                  <p className="text-sm text-muted-foreground">
                    Tu wallet está conectada, pero la bandeja necesita una sesión verificada del Hub.
                    {process.env.NODE_ENV !== 'production' &&
                    process.env.NEXT_PUBLIC_ROLE_SWITCHER === 'true'
                      ? ' El cambio de rol local no crea esta sesión ni otorga permisos de servidor.'
                      : ''}
                  </p>
                  <SiweSessionBanner compact />
                </div>
              ) : sessionState === 'no_wallet' ? (
                <div className="mt-5 space-y-4">
                  <p className="text-sm text-muted-foreground">
                    Conecta tu wallet para verificar tu sesión y cargar tus pacientes.
                  </p>
                  <CTAButton className="w-full" disabled={!ready} onClick={() => void login()}>
                    Conectar wallet
                  </CTAButton>
                </div>
              ) : (
                <p className="mt-5 flex items-center justify-center text-sm text-muted-foreground">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Verificando tu sesión…
                </p>
              )}
            </GlassCard>
          </div>
        </Section>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-background">
      <Section>
        <div className="container mx-auto px-4 sm:px-6">
          <div className="mb-8 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4">
              <div className="rounded-xl bg-gradient-to-r from-blue-500 to-purple-600 p-4">
                <Users className="h-8 w-8 text-white" />
              </div>
              <div>
                <GradientText as="h1" className="text-4xl font-bold md:text-5xl">
                  Mis usuarios
                </GradientText>
                <p className="mt-1 text-muted-foreground">
                  Pacientes emparejados, sesiones y valoraciones reales.
                </p>
              </div>
            </div>
            <CTAButton
              variant="secondary"
              size="sm"
              disabled={loading}
              onClick={() => void loadRoster()}
            >
              <RefreshCw className={`mr-2 h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              Actualizar
            </CTAButton>
          </div>

          {loading ? (
            <GlassCard className="flex min-h-56 items-center justify-center p-8 text-muted-foreground">
              <Loader2 className="mr-3 h-5 w-5 animate-spin" />
              Cargando tus usuarios…
            </GlassCard>
          ) : error ? (
            <GlassCard className="p-8 text-center">
              <AlertCircle className="mx-auto mb-4 h-10 w-10 text-yellow-400" />
              <h2 className="text-xl font-semibold">No pudimos cargar la bandeja</h2>
              <p className="mx-auto mt-2 max-w-xl text-sm text-muted-foreground">{error}</p>
              <CTAButton className="mt-5" onClick={() => void loadRoster()}>
                Reintentar
              </CTAButton>
            </GlassCard>
          ) : data ? (
            <>
              <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <MetricCard
                  title="Usuarios activos"
                  value={data.metrics.activeUsers}
                  detail={`${data.capacity.available} espacios disponibles de ${data.capacity.max}`}
                  icon={Users}
                />
                <MetricCard
                  title="Sesiones hoy"
                  value={data.metrics.sessionsToday}
                  detail={`Zona horaria: ${data.metrics.timeZone}`}
                  icon={Calendar}
                />
                <MetricCard
                  title="Pendientes"
                  value={data.metrics.pendingSessions}
                  detail="Solicitudes por atender"
                  icon={Clock}
                />
                <MetricCard
                  title="Valoración"
                  value={
                    data.metrics.reviewAverage === null
                      ? 'Sin reseñas'
                      : ratingFormatter.format(data.metrics.reviewAverage)
                  }
                  detail={
                    data.metrics.reviewCount === 0
                      ? 'Aún no hay valoraciones publicadas'
                      : `${data.metrics.reviewCount} ${
                          data.metrics.reviewCount === 1 ? 'reseña publicada' : 'reseñas publicadas'
                        }`
                  }
                  icon={Star}
                />
              </div>

              <GlassCard className="mb-8 p-4">
                <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                  <label className="relative block flex-1 md:max-w-md">
                    <span className="sr-only">Buscar por nombre o email</span>
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <input
                      type="search"
                      value={searchTerm}
                      onChange={(event) => setSearchTerm(event.target.value)}
                      placeholder="Buscar por nombre o email…"
                      className="w-full rounded-lg border border-white/10 bg-background/50 py-2 pl-10 pr-3 text-sm outline-none focus:border-mauve-500"
                    />
                  </label>
                  <label className="flex items-center gap-2 text-sm text-muted-foreground">
                    <span>Estado</span>
                    <select
                      aria-label="Filtrar por estado"
                      value={filterStatus}
                      onChange={(event) => setFilterStatus(event.target.value as RosterStatusFilter)}
                      className="rounded-lg border border-white/10 bg-background px-3 py-2 text-foreground outline-none focus:border-mauve-500"
                    >
                      <option value="all">Todos</option>
                      <option value="active">Activos</option>
                      <option value="paused">Pausados</option>
                      <option value="ended">Finalizados</option>
                    </select>
                  </label>
                </div>
              </GlassCard>

              {!hasVisibleMatches ? (
                <GlassCard className="p-10 text-center">
                  <Users className="mx-auto mb-4 h-12 w-12 text-muted-foreground" />
                  <h2 className="text-xl font-semibold">
                    {hasAnyMatches ? 'No hay coincidencias' : 'Todavía no tienes usuarios'}
                  </h2>
                  <p className="mx-auto mt-2 max-w-lg text-sm text-muted-foreground">
                    {hasAnyMatches
                      ? 'Prueba otra búsqueda o cambia el filtro de estado.'
                      : 'Cuando una persona quede emparejada contigo mediante reserva o matching aparecerá aquí.'}
                  </p>
                </GlassCard>
              ) : (
                <div className="space-y-8">
                  {filteredActive.length > 0 ? (
                    <section aria-labelledby="active-users-title">
                      <h2 id="active-users-title" className="mb-4 text-xl font-semibold">
                        Usuarios activos ({filteredActive.length})
                      </h2>
                      <div className="grid grid-cols-1 gap-5 2xl:grid-cols-2">
                        {filteredActive.map((match) => (
                          <ActiveMatchCard key={match.id} match={match} />
                        ))}
                      </div>
                    </section>
                  ) : null}

                  {filteredHistory.length > 0 ? (
                    <section aria-labelledby="user-history-title">
                      <h2 id="user-history-title" className="mb-4 text-xl font-semibold">
                        Historial de emparejamientos ({filteredHistory.length})
                      </h2>
                      <div className="space-y-3">
                        {filteredHistory.map((match) => (
                          <HistoryMatchCard key={match.id} match={match} />
                        ))}
                      </div>
                    </section>
                  ) : null}
                </div>
              )}
            </>
          ) : null}
        </div>
      </Section>
    </div>
  )
}
