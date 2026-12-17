'use client'

import { useCallback, useEffect, useState } from 'react'
import { ExternalLink, Loader2, LockKeyhole, RefreshCw, Share2 } from 'lucide-react'
import { GlassCard } from '@/components/ui/GlassCard'
import { useSiweSession } from '@/lib/auth/use-siwe-session'
import { PassportBadgeSeal } from '@/components/passport/PassportBadgeSeal'
import type {
  PassportBadgeView,
  PassportMePayload,
  PassportRewardView,
} from '@/lib/passport/types'

function rewardStatusLabel(reward: PassportRewardView): string {
  if (reward.status === 'unlocked') return 'Desbloqueada'
  if (!reward.isActive) return 'Próximamente'
  return 'Bloqueada'
}

function BadgeTile({ badge }: { badge: PassportBadgeView }) {
  return (
    <div
      className="flex min-w-0 flex-col items-center gap-2"
      title={badge.description ?? badge.title}
    >
      <PassportBadgeSeal title={badge.title} imageUrl={badge.imageUrl} earned={badge.earned} />
      <div className="text-center">
        <p className="line-clamp-2 text-xs font-medium leading-snug text-foreground">{badge.title}</p>
        <p className="mt-0.5 text-[11px] text-muted-foreground">
          {badge.earned
            ? 'Obtenido'
            : typeof badge.progress === 'number' && badge.progress > 0
              ? `${badge.progress}%`
              : 'Pendiente'}
        </p>
      </div>
    </div>
  )
}

function BadgeGroup({
  badges,
  heading,
}: {
  badges: PassportBadgeView[]
  heading: string
}) {
  if (badges.length === 0) return null
  return (
    <div>
      <p className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        {heading} · {badges.length}
      </p>
      <div className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 lg:grid-cols-5">
        {badges.map((badge) => (
          <BadgeTile key={badge.id} badge={badge} />
        ))}
      </div>
    </div>
  )
}

export function PassportShelf() {
  const { sessionUserId } = useSiweSession()
  const [data, setData] = useState<PassportMePayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [savingPrivacy, setSavingPrivacy] = useState(false)
  const [privacyError, setPrivacyError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const response = await fetch('/api/passport/me', { cache: 'no-store' })
      const body = (await response.json().catch(() => ({}))) as Partial<PassportMePayload> & {
        error?: string
      }
      if (!response.ok) throw new Error(body.error || 'No se pudo cargar Motus Passport')
      setData(body as PassportMePayload)
    } catch (fetchError) {
      setError(
        fetchError instanceof Error ? fetchError.message : 'No se pudo cargar Motus Passport'
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load, sessionUserId])

  const togglePrivacy = async () => {
    if (!data || savingPrivacy) return
    const next = !data.publicBadges
    setSavingPrivacy(true)
    setPrivacyError(null)
    try {
      const response = await fetch('/api/passport/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ publicBadges: next }),
      })
      const body = (await response.json().catch(() => ({}))) as {
        publicBadges?: boolean
        error?: string
      }
      if (!response.ok) throw new Error(body.error || 'No se pudo guardar la preferencia')
      setData((current) => (current ? { ...current, publicBadges: Boolean(body.publicBadges) } : current))
    } catch (saveError) {
      setPrivacyError(
        saveError instanceof Error ? saveError.message : 'No se pudo guardar la preferencia'
      )
    } finally {
      setSavingPrivacy(false)
    }
  }

  if (loading) {
    return (
      <GlassCard className="mb-6 flex min-h-36 items-center justify-center text-muted-foreground">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Cargando Motus Passport...
      </GlassCard>
    )
  }

  if (error || !data) {
    return (
      <GlassCard className="mb-6 flex min-h-36 flex-col items-center justify-center gap-3 p-5 text-center">
        <p className="text-sm text-muted-foreground">{error || 'No pudimos cargar Motus Passport.'}</p>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-mauve-700 dark:text-mauve-300 hover:underline"
        >
          <RefreshCw className="h-4 w-4" aria-hidden />
          Reintentar
        </button>
      </GlassCard>
    )
  }

  const progress = data.summary.total > 0
    ? Math.round((data.summary.earned / data.summary.total) * 100)
    : 0
  const academicBadges = data.badges.filter((badge) => badge.category !== 'professional')
  const professionalBadges = data.badges.filter((badge) => badge.category === 'professional')
  const futureReward = data.rewards.find((reward) => reward.status !== 'unlocked') ?? null

  return (
    <GlassCard className="mb-6 overflow-hidden border-mauve-400/20 p-0">
      <div className="relative bg-gradient-to-br from-mauve-500/15 via-transparent to-iris-500/15 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.24em] text-mauve-700 dark:text-mauve-300">
              Motus Passport
            </p>
            <h2 className="mt-1 text-xl font-bold sm:text-2xl">Tu colección de sellos</h2>
            <p className="mt-1 max-w-xl text-sm text-muted-foreground">
              Cada curso completado suma un sello a tu pasaporte.
            </p>
          </div>
          <div className="text-right">
            <p className="text-2xl font-bold">
              {data.summary.earned}
              <span className="text-base text-muted-foreground">/{data.summary.total}</span>
            </p>
            <p className="text-xs text-muted-foreground">sellos obtenidos</p>
            {data.motusName ? (
              <p className="mt-1 text-xs text-mauve-700 dark:text-mauve-300">{data.motusName}</p>
            ) : null}
          </div>
        </div>

        <div className="mt-4 flex items-center gap-3">
          <div
            className="h-2 flex-1 overflow-hidden rounded-full bg-foreground/10"
            role="progressbar"
            aria-label="Progreso de tu colección de sellos"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
          >
            <div
              className="h-full rounded-full bg-gradient-to-r from-mauve-500 to-iris-500 transition-[width] duration-500"
              style={{ width: `${progress}%` }}
            />
          </div>
          <span className="text-xs font-medium text-muted-foreground">{progress}%</span>
        </div>
      </div>

      <div className="p-4 sm:p-5">
        <div className="space-y-6">
          <BadgeGroup badges={academicBadges} heading="Logros académicos" />
          <BadgeGroup badges={professionalBadges} heading="Certificaciones profesionales" />
        </div>

        {futureReward ? (
          <div className="mt-5 flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-foreground/15 bg-foreground/[0.03] p-3 sm:p-4">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-mauve-500/15 text-mauve-700 dark:text-mauve-300">
              <LockKeyhole className="h-4 w-4" aria-hidden />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-mauve-700 dark:text-mauve-300">
                Próxima recompensa
              </p>
              <p className="mt-0.5 text-sm font-semibold">{futureReward.title}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {futureReward.isActive
                  ? 'Recompensa disponible pronto.'
                  : 'Condiciones por anunciar. Tu colección sigue creciendo.'}
              </p>
            </div>
            <span className="rounded-full border border-foreground/10 bg-foreground/5 px-2.5 py-1 text-[11px] text-muted-foreground">
              {rewardStatusLabel(futureReward)}
            </span>
          </div>
        ) : null}

        <div className="mt-5 flex flex-col gap-3 border-t border-foreground/10 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <Share2 className="mt-0.5 h-4 w-4 shrink-0 text-mauve-700 dark:text-mauve-300" aria-hidden />
            <div>
              <p className="text-sm font-medium">Compartir mis logros en mi perfil público</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {data.hasPublicProfile
                  ? 'Se mostrarán en tu perfil público de psicoterapia.'
                  : 'Aún no tienes un perfil público activo. La preferencia quedará guardada.'}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-3 self-end sm:self-auto">
            {data.publicProfileUrl && data.publicBadges ? (
              <a
                href={data.publicProfileUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-mauve-700 dark:text-mauve-300 hover:underline"
              >
                Ver perfil
                <ExternalLink className="h-3 w-3" aria-hidden />
              </a>
            ) : null}
            <button
              type="button"
              role="switch"
              aria-checked={data.publicBadges}
              aria-label="Compartir mis logros en mi perfil público"
              onClick={() => void togglePrivacy()}
              disabled={savingPrivacy}
              className={`relative inline-flex h-6 w-11 items-center rounded-full border transition-colors ${
                data.publicBadges
                  ? 'border-mauve-400/50 bg-mauve-500/60'
                  : 'border-foreground/15 bg-foreground/10'
              } disabled:cursor-wait disabled:opacity-60`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                  data.publicBadges ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </div>
        {privacyError ? (
          <p className="mt-2 text-xs text-red-300" role="alert">
            {privacyError}
          </p>
        ) : null}
        {data.badges.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">
            Todavía no hay sellos disponibles. Completa un curso para empezar tu colección.
          </p>
        ) : null}
      </div>
    </GlassCard>
  )
}
