'use client'

import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Circle,
  FileText,
  Loader2,
  Lock,
  X,
} from 'lucide-react'
import { CTAButton } from '@/components/ui/CTAButton'
import { CourseProgressBar } from '@/components/academy/CourseProgressBar'
import { PraxisCollectionProgress } from '@/components/academy/PraxisCatalog'
import { GlassCard } from '@/components/ui/GlassCard'
import { GradientText } from '@/components/ui/GradientText'
import { Section } from '@/components/ui/Section'
import { renderMarkdown, videoEmbedUrl } from '@/lib/academy/markdown'
import { fetchLessonMediaUrl } from '@/lib/academy/media-client'
import type { PdfResource } from '@/lib/academy/media'
import {
  fetchLessonProgress,
  markLessonCompleteApi,
  migrateLegacyLocalProgress,
} from '@/lib/academy/lesson-progress'
import { findCachedCourseBySlug, isCoursesCacheFresh } from '@/lib/academy/courses-cache'
import { resolveRouteBlockSlug } from '@/lib/academy/route-blocks'
import { PRAXIS_BLOCK_SLUG } from '@/lib/academy/praxis-catalog'
import { invalidateUserEnrollmentsCache } from '@/lib/academy/enrollments-cache'
import {
  ensurePublishedCourse,
  fetchGatedLesson,
  fetchUserEnrollments,
  getNextLesson,
  type EnrollmentSummary,
  type GatedLessonResponse,
  type PublicCourse,
} from '@/lib/academy/public-course'
import {
  coursePriceAmount,
  courseRequiresPayment,
  formatCoursePrice,
  type CourseCurrency,
} from '@/lib/academy/course-pricing'
import { isAcademyComplimentaryPreview } from '@/lib/academy/complimentary-preview'
import { isMonthlyCourse } from '@/lib/academy/enrollment-access'
import { authFetch, fetchAppSession } from '@/lib/auth/client'
import { useSiweSession } from '@/lib/auth/use-siwe-session'
import { useWallet } from '@/lib/wallet'

const DISPLAY_CURRENCY_KEY = 'academy-display-currency'

function isAbortError(error: unknown): boolean {
  if (error instanceof DOMException && error.name === 'AbortError') return true
  return error instanceof Error && error.name === 'AbortError'
}

function LessonNotFound() {
  return (
    <div className="flex min-h-[65vh] items-center justify-center px-6">
      <GlassCard className="max-w-md p-8 text-center">
        <BookOpen className="mx-auto mb-4 h-10 w-10 text-mauve-400" />
        <h1 className="mb-2 text-2xl font-bold">Lección no encontrada</h1>
        <p className="mb-6 text-sm text-muted-foreground">
          Esta lección no existe o todavía no está publicada.
        </p>
        <Link href="/academia">
          <CTAButton>Volver a la Academia</CTAButton>
        </Link>
      </GlassCard>
    </div>
  )
}

function LockedLessonPanel({
  course,
  courseSlug,
  onEnroll,
  enrolling,
  stripeEnabled,
  payCurrency,
}: {
  course: PublicCourse
  courseSlug: string
  onEnroll: () => void
  enrolling: boolean
  stripeEnabled: boolean
  payCurrency: CourseCurrency
}) {
  const hasCatalogPrice = coursePriceAmount(course) > 0
  const paidCourse = courseRequiresPayment(course)
  const monthlyMembership = isMonthlyCourse(course)
  const usesStripeCheckout = paidCourse && stripeEnabled
  const complimentaryQaEnroll =
    isAcademyComplimentaryPreview() && hasCatalogPrice && !usesStripeCheckout
  const priceLabel = formatCoursePrice(course)

  const description = usesStripeCheckout
    ? monthlyMembership
      ? `Este curso requiere una membresía mensual (${priceLabel}) para acceder a esta lección.`
      : `Este curso requiere pago (${priceLabel}) para acceder a esta lección.`
    : complimentaryQaEnroll
      ? monthlyMembership
        ? `Membresía comercial (${priceLabel}). En QA puedes inscribirte sin cobro para acceder a esta lección.`
        : `Precio comercial (${priceLabel}). En QA puedes inscribirte sin cobro para acceder a esta lección.`
      : paidCourse && !stripeEnabled
        ? 'Este curso requiere pago, pero el checkout no está disponible en este momento.'
        : 'Inscríbete en el curso para acceder a esta lección.'

  const ctaLabel = usesStripeCheckout
    ? monthlyMembership
      ? 'Activar membresía'
      : 'Comprar curso'
    : complimentaryQaEnroll
      ? 'Inscribirse (QA sin cobro)'
      : 'Inscribirse al curso'

  return (
    <GlassCard className="p-8 text-center">
      <Lock className="mx-auto mb-4 h-10 w-10 text-mauve-400" />
      <h2 className="mb-2 text-xl font-semibold">Contenido bloqueado</h2>
      <p className="mb-6 text-sm text-muted-foreground">{description}</p>
      <div className="flex flex-wrap justify-center gap-3">
        <CTAButton onClick={onEnroll} disabled={enrolling} className="gap-2">
          {enrolling && <Loader2 className="h-4 w-4 animate-spin" />}
          {enrolling ? 'Procesando…' : ctaLabel}
        </CTAButton>
        <Link href={`/academia/${courseSlug}`}>
          <CTAButton variant="secondary">Ver curso</CTAButton>
        </Link>
      </div>
      {usesStripeCheckout && (
        <p className="mt-4 text-xs text-muted-foreground">
          Pago seguro con Stripe · moneda: {payCurrency}. Compra sin crear cuenta; activa tu
          acceso desde el correo.
        </p>
      )}
    </GlassCard>
  )
}

function VideoEmbed({ url }: { url: string }) {
  const embed = videoEmbedUrl(url)
  if (!embed) return null

  if (embed.type === 'iframe') {
    return (
      <div className="mb-6 aspect-video overflow-hidden rounded-lg border border-white/10">
        <iframe
          src={embed.src}
          title="Video de la lección"
          className="h-full w-full"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      </div>
    )
  }

  return (
    <div className="mb-6 overflow-hidden rounded-lg border border-white/10">
      <video src={embed.src} controls className="w-full" preload="metadata">
        <track kind="captions" />
      </video>
    </div>
  )
}

function PdfResourcesPanel({
  lessonId,
  resources,
}: {
  lessonId: string
  resources: PdfResource[]
}) {
  const [openingId, setOpeningId] = useState<string | null>(null)
  const [openError, setOpenError] = useState<string | null>(null)

  if (resources.length === 0) return null

  const handleOpen = async (resource: PdfResource) => {
    setOpeningId(resource.id)
    setOpenError(null)
    try {
      const signedUrl = await fetchLessonMediaUrl(lessonId, resource.storagePath)
      window.open(signedUrl, '_blank', 'noopener,noreferrer')
    } catch (error) {
      setOpenError(error instanceof Error ? error.message : 'No se pudo abrir el PDF')
    } finally {
      setOpeningId(null)
    }
  }

  return (
    <div className="mb-6 rounded-lg border border-white/10 bg-white/5 p-4">
      <h3 className="mb-3 text-sm font-semibold text-white">Recursos descargables</h3>
      <ul className="space-y-2">
        {resources.map((resource) => (
          <li key={resource.id}>
            <button
              type="button"
              onClick={() => void handleOpen(resource)}
              disabled={openingId === resource.id}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm text-mauve-200 hover:bg-white/10 disabled:opacity-60"
            >
              {openingId === resource.id ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
              ) : (
                <FileText className="h-4 w-4 shrink-0" />
              )}
              <span className="truncate">{resource.name}</span>
            </button>
          </li>
        ))}
      </ul>
      {openError && <p className="mt-2 text-xs text-red-300">{openError}</p>}
    </div>
  )
}

function LessonCompleteConfirmDialog({
  open,
  confirming,
  isLastLesson,
  error,
  onClose,
  onConfirm,
}: {
  open: boolean
  confirming: boolean
  isLastLesson: boolean
  error: string | null
  onClose: () => void
  onConfirm: () => void
}) {
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  useEffect(() => {
    if (!open) return

    const shell = document.querySelector<HTMLElement>('[data-app-shell-scroll]')
    const targets = [document.body, shell].filter((el): el is HTMLElement => Boolean(el))
    const previous = targets.map((el) => ({
      el,
      overflow: el.style.overflow,
      paddingRight: el.style.paddingRight,
    }))
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth

    for (const el of targets) {
      el.style.overflow = 'hidden'
      if (scrollbarWidth > 0 && el === document.body) {
        el.style.paddingRight = `${scrollbarWidth}px`
      }
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !confirming) onClose()
    }
    window.addEventListener('keydown', onKeyDown)

    return () => {
      window.removeEventListener('keydown', onKeyDown)
      for (const entry of previous) {
        entry.el.style.overflow = entry.overflow
        entry.el.style.paddingRight = entry.paddingRight
      }
    }
  }, [open, confirming, onClose])

  if (!open || !mounted) return null

  return createPortal(
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="presentation"
      onClick={() => {
        if (!confirming) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="lesson-complete-dialog-title"
        className="w-full max-w-sm rounded-xl border border-white/10 bg-background p-5 shadow-2xl sm:p-6"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-mauve-500/15">
            <CheckCircle2 className="h-5 w-5 text-mauve-300" />
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={confirming}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-white/10 disabled:opacity-50"
            aria-label="Cerrar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <h2 id="lesson-complete-dialog-title" className="mb-2 text-lg font-semibold text-white">
          ¿Leíste esta lección?
        </h2>
        <p className="mb-5 text-sm leading-relaxed text-muted-foreground">
          Al confirmar, la marcaremos como completada y actualizaremos tu progreso en el curso.
          Puedes regresar a ella en cualquier momento, siempre que tengas acceso a la plataforma.
        </p>

        {error && (
          <p className="mb-4 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2">
          <CTAButton type="button" variant="ghost" size="sm" onClick={onClose} disabled={confirming}>
            Cancelar
          </CTAButton>
          <CTAButton type="button" size="sm" onClick={onConfirm} disabled={confirming} className="gap-2">
            {confirming && <Loader2 className="h-4 w-4 animate-spin" />}
            {isLastLesson ? 'Completar curso' : 'Confirmar y continuar'}
          </CTAButton>
        </div>
      </div>
    </div>,
    document.body
  )
}

export function LessonPlayer({
  courseSlug: rawCourseSlug,
  lessonSlug,
}: {
  courseSlug: string
  lessonSlug: string
}) {
  const courseSlug = resolveRouteBlockSlug(rawCourseSlug)
  const router = useRouter()
  const { login, authenticated, ready } = useWallet()
  const { sessionState, signing, signError, signIn, ensureAccount } = useSiweSession()

  const [course, setCourse] = useState<PublicCourse | null>(() => findCachedCourseBySlug(courseSlug))
  const [lessonData, setLessonData] = useState<GatedLessonResponse | null>(null)
  const [enrollment, setEnrollment] = useState<EnrollmentSummary | null>(null)
  const [completedIds, setCompletedIds] = useState<Set<string>>(new Set())
  const [userId, setUserId] = useState<string | null>(null)

  const [loading, setLoading] = useState(() => findCachedCourseBySlug(courseSlug) === null)
  const [refreshing, setRefreshing] = useState(false)
  const [missing, setMissing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [enrolling, setEnrolling] = useState(false)
  const [stripeEnabled, setStripeEnabled] = useState(false)
  const [payCurrency, setPayCurrency] = useState<CourseCurrency>('USD')
  const [markingComplete, setMarkingComplete] = useState(false)
  const [confirmAdvanceOpen, setConfirmAdvanceOpen] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  const isLessonComplete = lessonData ? completedIds.has(lessonData.lesson.id) : false

  const loadProgress = useCallback(
    async (activeEnrollment: EnrollmentSummary, activeUserId: string, courseId: string, signal?: AbortSignal) => {
      const migrated = await migrateLegacyLocalProgress({
        userId: activeUserId,
        courseId,
        enrollmentId: activeEnrollment.id,
        signal,
      })
      if (signal?.aborted) return

      const progress = migrated ?? (await fetchLessonProgress(activeEnrollment.id, signal))
      if (signal?.aborted) return

      setCompletedIds(new Set(progress.completedLessonIds))
      setEnrollment({
        ...activeEnrollment,
        progress: progress.progress,
        completed: progress.completed,
      })
    },
    []
  )

  const loadData = useCallback(async (signal?: AbortSignal, isRefresh = false) => {
    const cached = findCachedCourseBySlug(courseSlug)
    if (cached) {
      setCourse(cached)
    }

    if (isRefresh) {
      setRefreshing(true)
    } else if (!cached) {
      setLoading(true)
    }
    setMissing(false)
    setError(null)

    try {
      const coursePromise = cached && isCoursesCacheFresh()
        ? Promise.resolve(cached)
        : ensurePublishedCourse(courseSlug, signal)

      const [match, gated, session] = await Promise.all([
        coursePromise,
        fetchGatedLesson(courseSlug, lessonSlug, signal),
        fetchAppSession(),
      ])

      if (signal?.aborted) return

      if (!match) {
        setMissing(true)
        return
      }

      setCourse(match)
      setLessonData(gated)
      setEnrollment(gated.enrollment ?? null)
      setLoading(false)
      setRefreshing(false)

      if (!session.userId) return

      setUserId(session.userId)

      let activeEnrollment = gated.enrollment ?? null
      if (!activeEnrollment) {
        const enrollments = await fetchUserEnrollments(session.userId, signal)
        if (signal?.aborted) return
        activeEnrollment = enrollments.find((item) => item.courseId === match.id) ?? null
        if (activeEnrollment) setEnrollment(activeEnrollment)
      }

      if (activeEnrollment) {
        try {
          await loadProgress(activeEnrollment, session.userId, match.id, signal)
        } catch (progressError) {
          if (signal?.aborted || isAbortError(progressError)) return
          console.warn('[LessonPlayer] Progress load failed:', progressError)
        }
      }
    } catch (fetchError) {
      if (signal?.aborted || isAbortError(fetchError)) return
      if (fetchError instanceof Error && fetchError.message === 'NOT_FOUND') {
        setMissing(true)
        return
      }
      setError(fetchError instanceof Error ? fetchError.message : 'No se pudo cargar la lección')
    } finally {
      if (signal?.aborted) return
      setLoading(false)
      setRefreshing(false)
    }
  }, [courseSlug, lessonSlug, loadProgress])

  useEffect(() => {
    const controller = new AbortController()
    const isRefresh = Boolean(course)
    void loadData(controller.signal, isRefresh).catch((error) => {
      if (isAbortError(error)) return
    })
    return () => controller.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- course ref tracks whether initial load happened
  }, [courseSlug, lessonSlug, loadData])

  useEffect(() => {
    void fetch('/api/stripe/status')
      .then((response) => response.json())
      .then((body: { enabled?: boolean }) => setStripeEnabled(Boolean(body.enabled)))
      .catch(() => setStripeEnabled(false))
  }, [])

  useEffect(() => {
    try {
      const currency = window.localStorage.getItem(DISPLAY_CURRENCY_KEY)
      if (currency === 'MXN' || currency === 'USD') setPayCurrency(currency)
    } catch {
      // keep USD default
    }
  }, [])

  const ensureSession = async (): Promise<string | null> => {
    if (!ready) return null
    if (!authenticated) {
      await login()
      return null
    }

    let session = await fetchAppSession()
    if (!session.authenticated) {
      const signed = await signIn()
      if (!signed) return null
      session = await fetchAppSession()
    }

    if (!session.userId) {
      const completed = await ensureAccount()
      if (!completed) return null
      session = await fetchAppSession()
    }

    if (!session.userId) return null
    setUserId(session.userId)
    return session.userId
  }

  const handleEnroll = async () => {
    if (!course) return
    setEnrolling(true)
    setActionError(null)

    try {
      // Guest Checkout: paid courses go straight to Stripe without requiring
      // an account. Signed-in buyers still attach the order to their userId.
      if (courseRequiresPayment(course) && stripeEnabled) {
        const session = await fetchAppSession().catch(() => null)
        const sessionUserId =
          session?.authenticated && session.userId ? session.userId : null
        const response = await authFetch('/api/stripe/checkout-session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...(sessionUserId ? { userId: sessionUserId } : {}),
            courseId: course.id,
            currency: payCurrency,
          }),
        })

        if (!response.ok) {
          const body = (await response.json().catch(() => ({}))) as { error?: string }
          throw new Error(body.error || 'No se pudo iniciar el pago')
        }

        const body = (await response.json()) as { url?: string }
        if (!body.url) {
          throw new Error('No se recibió la URL de pago')
        }

        window.location.href = body.url
        return
      }

      const activeUserId = userId || (await ensureSession())
      if (!activeUserId) {
        setActionError('Inicia sesión para inscribirte al curso.')
        return
      }

      const response = await authFetch('/api/enrollments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: activeUserId, courseId: course.id }),
      })

      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: string }
        throw new Error(body.error || 'No se pudo completar la inscripción')
      }

      const body = (await response.json()) as { enrollment?: EnrollmentSummary }
      const created = body.enrollment ?? null
      invalidateUserEnrollmentsCache()
      setEnrollment(created)
      if (created && activeUserId) {
        try {
          await loadProgress(created, activeUserId, course.id)
        } catch (progressError) {
          console.warn('[LessonPlayer] Progress load after enroll failed:', progressError)
        }
        await loadData()
      } else {
        await loadData()
      }
    } catch (enrollError) {
      setActionError(enrollError instanceof Error ? enrollError.message : 'Error al inscribirse')
    } finally {
      setEnrolling(false)
    }
  }

  const markLessonComplete = async (): Promise<boolean> => {
    if (!course || !lessonData || !lessonData.access.allowed) return false

    setMarkingComplete(true)
    setActionError(null)

    try {
      const activeUserId = userId || (await ensureSession())
      if (!activeUserId) {
        setActionError('Inicia sesión para guardar tu progreso.')
        return false
      }

      // Progress always requires enrollment — including free-preview lessons
      // (preview only unlocks reading, not saving completion).
      if (!enrollment) {
        if (courseRequiresPayment(course) && stripeEnabled) {
          throw new Error('Debes inscribirte al curso (pago) para guardar progreso.')
        }

        const enrollResponse = await authFetch('/api/enrollments', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId: activeUserId, courseId: course.id }),
        })
        if (!enrollResponse.ok) {
          const body = (await enrollResponse.json().catch(() => ({}))) as { error?: string }
          throw new Error(body.error || 'Debes inscribirte al curso para guardar progreso.')
        }
        const enrollBody = (await enrollResponse.json()) as { enrollment?: EnrollmentSummary }
        if (enrollBody.enrollment) {
          setEnrollment(enrollBody.enrollment)
        }
      }

      const result = await markLessonCompleteApi(lessonData.lesson.id)
      invalidateUserEnrollmentsCache()
      setCompletedIds(new Set(result.completedLessonIds))
      setEnrollment((current) => ({
        id: result.enrollment.id,
        userId: current?.userId ?? activeUserId,
        courseId: result.courseId,
        progress: result.progress,
        completed: result.completed,
      }))
      return true
    } catch (markError) {
      if (markError instanceof Error && markError.message === 'NOT_ENROLLED') {
        setActionError('Debes inscribirte al curso para guardar progreso.')
      } else {
        setActionError(markError instanceof Error ? markError.message : 'Error al marcar completada')
      }
      return false
    } finally {
      setMarkingComplete(false)
    }
  }

  if (loading && !course) {
    return (
      <div className="flex min-h-[65vh] items-center justify-center text-muted-foreground">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Cargando lección...
      </div>
    )
  }

  if (missing && !course) return <LessonNotFound />

  if ((error || !course || !lessonData) && !refreshing) {
    return (
      <div className="flex min-h-[65vh] items-center justify-center px-6">
        <GlassCard className="max-w-md p-8 text-center">
          <h1 className="mb-2 text-xl font-semibold">No pudimos cargar la lección</h1>
          <p className="mb-6 text-sm text-muted-foreground">{error || 'Error desconocido'}</p>
          <Link href={`/academia/${courseSlug}`}>
            <CTAButton>Volver al curso</CTAButton>
          </Link>
        </GlassCard>
      </div>
    )
  }

  if (!course || !lessonData) {
    return (
      <div className="flex min-h-[65vh] items-center justify-center text-muted-foreground">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Cargando lección...
      </div>
    )
  }

  const { lesson, access } = lessonData
  const isEnrolled = Boolean(enrollment) || access.enrolled
  const contentHtml = lesson.contentMDX
    ? renderMarkdown(lesson.contentMDX, { lessonContent: true })
    : ''
  const contentWithoutHeading = (lesson.contentMDX || '').replace(/^#\s+[^\n]+\n+/, '').trim()
  const summaryRepeatsBody = Boolean(
    lesson.summary &&
      contentWithoutHeading &&
      contentWithoutHeading.startsWith(lesson.summary.trim()),
  )
  const showCloseCollectionProgress =
    courseSlug === PRAXIS_BLOCK_SLUG && lesson.slug === 'de-praxis-a-validacion'
  const nextLesson = getNextLesson(course, lessonSlug)
  const isLastLesson = !nextLesson
  const usesStripeCheckout = courseRequiresPayment(course) && stripeEnabled

  const navigateAfterLesson = () => {
    if (nextLesson) {
      router.push(`/academia/${courseSlug}/leccion/${nextLesson.slug}`)
      return
    }
    router.push(`/academia/${courseSlug}`)
  }

  const handleAdvanceClick = () => {
    if (isLessonComplete) {
      navigateAfterLesson()
      return
    }
    setActionError(null)
    setConfirmAdvanceOpen(true)
  }

  const handleConfirmAdvance = async () => {
    const success = await markLessonComplete()
    if (!success) return
    setConfirmAdvanceOpen(false)
    navigateAfterLesson()
  }

  const handleSignInAndEnroll = async () => {
    const signed = await signIn()
    if (!signed) return
    await handleEnroll()
  }

  return (
    <div className="min-h-screen bg-background">
      <Section padding="md">
        <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
          <motion.div
            initial={{ opacity: 0, x: -16 }}
            animate={{ opacity: 1, x: 0 }}
            className="mb-4 flex flex-col gap-3 sm:mb-6 sm:flex-row sm:flex-wrap sm:items-center sm:gap-4"
          >
            <Link href={`/academia/${courseSlug}`} className="w-full sm:w-auto">
              <CTAButton variant="secondary" size="sm" className="max-w-full">
                <ArrowLeft className="mr-2 h-4 w-4 shrink-0" />
                <span className="truncate">{course.title}</span>
              </CTAButton>
            </Link>
            {enrollment && (
              <div className="w-full min-w-0 sm:max-w-xs sm:flex-1">
                <CourseProgressBar
                  progress={enrollment.progress}
                  completed={enrollment.completed}
                  label="Progreso"
                  compact
                />
              </div>
            )}
            {refreshing && (
              <Loader2 className="h-4 w-4 animate-spin text-mauve-400" aria-label="Actualizando lección" />
            )}
          </motion.div>

          <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(240px,1fr)_minmax(0,2.5fr)] lg:gap-8">
            <aside className="order-last min-w-0 lg:order-none">
              <GlassCard className="overflow-hidden lg:sticky lg:top-24">
                <div className="border-b border-white/10 px-4 py-4 sm:px-5">
                  <p className="text-xs font-medium uppercase text-mauve-400">Contenido</p>
                  <h2 className="mt-1 text-base font-semibold leading-snug sm:text-lg">{course.title}</h2>
                </div>
                <div className="max-h-[50vh] overflow-y-auto lg:max-h-[70vh]">
                  {course.modules.map((module, moduleIndex) => (
                    <div key={module.id} className="border-b border-white/10 last:border-b-0">
                      <p className="px-4 py-3 text-xs font-medium uppercase text-muted-foreground sm:px-5">
                        Módulo {moduleIndex + 1}: {module.title}
                      </p>
                      <div className="divide-y divide-white/5">
                        {module.lessons.map((item) => {
                          const active = item.slug === lessonSlug
                          const done = completedIds.has(item.id)
                          const locked = !item.isFreePreview && !isEnrolled

                          return (
                            <Link
                              key={item.id}
                              href={`/academia/${courseSlug}/leccion/${item.slug}`}
                              className={`flex items-center gap-3 px-4 py-3 text-sm transition-colors sm:px-5 ${
                                active
                                  ? 'bg-mauve-500/15 text-mauve-200'
                                  : 'text-muted-foreground hover:bg-black/5 hover:text-foreground dark:hover:bg-white/5 dark:hover:text-white'
                              }`}
                            >
                              {done ? (
                                <CheckCircle2 className="h-4 w-4 shrink-0 text-green-400" />
                              ) : locked ? (
                                <Lock className="h-4 w-4 shrink-0 opacity-60" />
                              ) : (
                                <Circle className="h-4 w-4 shrink-0 opacity-50" />
                              )}
                              <span className="min-w-0 truncate">{item.title}</span>
                            </Link>
                          )
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </GlassCard>
            </aside>

            <main className="order-first min-w-0 space-y-6 lg:order-none">
              <GlassCard className="min-w-0 overflow-hidden p-4 sm:p-6 md:p-8">
                <div className="mb-4 flex flex-wrap items-center gap-2">
                  {lesson.isFreePreview && (
                    <span className="rounded-full bg-green-500/15 px-3 py-1 text-xs text-green-300">
                      Vista previa
                    </span>
                  )}
                  {lesson.duration != null && (
                    <span className="rounded-full bg-white/10 px-3 py-1 text-xs text-muted-foreground">
                      {lesson.duration} min
                    </span>
                  )}
                </div>

                <GradientText as="h1" className="mb-3 break-words text-2xl font-bold sm:text-3xl">
                  {lesson.title}
                </GradientText>
                {lesson.summary && !summaryRepeatsBody && (
                  <p className="mb-6 break-words text-muted-foreground">{lesson.summary}</p>
                )}

                {!access.allowed ? (
                  <LockedLessonPanel
                    course={course}
                    courseSlug={courseSlug}
                    onEnroll={handleEnroll}
                    enrolling={enrolling}
                    stripeEnabled={stripeEnabled}
                    payCurrency={payCurrency}
                  />
                ) : (
                  <>
                    {!isEnrolled && (
                      <div className="mb-6 flex flex-col gap-3 rounded-xl border border-mauve-400/25 bg-mauve-500/10 p-4 sm:flex-row sm:items-center sm:justify-between">
                        <p className="text-sm text-mauve-100/90">
                          Estás viendo una vista previa. Inscríbete para guardar tu progreso en el curso.
                        </p>
                        <CTAButton
                          size="sm"
                          onClick={() => void handleEnroll()}
                          disabled={enrolling || signing}
                          className="shrink-0 gap-2"
                        >
                          {(enrolling || signing) && <Loader2 className="h-4 w-4 animate-spin" />}
                          Inscribirse
                        </CTAButton>
                      </div>
                    )}
                    {lesson.videoUrl && <VideoEmbed url={lesson.videoUrl} />}
                    {lesson.pdfResources && lesson.pdfResources.length > 0 && (
                      <PdfResourcesPanel lessonId={lesson.id} resources={lesson.pdfResources} />
                    )}
                    {contentHtml ? (
                      <div
                        className="academy-prose min-w-0"
                        dangerouslySetInnerHTML={{ __html: contentHtml }}
                      />
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        Esta lección aún no tiene contenido escrito.
                      </p>
                    )}
                    {showCloseCollectionProgress && (
                      <div className="mt-8">
                        <PraxisCollectionProgress />
                      </div>
                    )}

                    <div className="mt-8 flex flex-wrap items-center gap-3 border-t border-white/10 pt-6">
                      {nextLesson || !isLessonComplete ? (
                        <CTAButton
                          onClick={() => void handleAdvanceClick()}
                          disabled={markingComplete}
                          className="gap-2"
                        >
                          {markingComplete ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : null}
                          {nextLesson ? 'Siguiente lección' : 'Completar curso'}
                          {!markingComplete && <ArrowRight className="h-4 w-4" />}
                        </CTAButton>
                      ) : isLessonComplete && enrollment?.completed ? (
                        <Link href={`/academia/${courseSlug}`}>
                          <CTAButton variant="primary" className="gap-2">
                            <CheckCircle2 className="h-4 w-4" />
                            Curso completado
                          </CTAButton>
                        </Link>
                      ) : null}
                    </div>

                    <LessonCompleteConfirmDialog
                      open={confirmAdvanceOpen}
                      confirming={markingComplete}
                      isLastLesson={isLastLesson}
                      error={actionError}
                      onClose={() => {
                        setConfirmAdvanceOpen(false)
                        setActionError(null)
                      }}
                      onConfirm={() => void handleConfirmAdvance()}
                    />
                  </>
                )}

                {(actionError || signError) && (
                  <p className="mt-4 text-sm text-red-300">{actionError || signError}</p>
                )}

                {!usesStripeCheckout &&
                  !authenticated &&
                  ready &&
                  sessionState === 'no_wallet' &&
                  access.requiresEnrollment && (
                  <p className="mt-4 text-sm text-muted-foreground">
                    <button type="button" onClick={() => void login().catch(() => undefined)} className="text-mauve-300 underline">
                      Inicia sesión
                    </button>{' '}
                    para inscribirte y acceder al contenido completo.
                  </p>
                )}

                {!usesStripeCheckout && sessionState === 'needs_signature' && (
                  <div className="mt-4">
                    <CTAButton
                      size="sm"
                      onClick={() => void handleSignInAndEnroll()}
                      disabled={signing || enrolling}
                      className="gap-2"
                    >
                      {(signing || enrolling) && <Loader2 className="h-4 w-4 animate-spin" />}
                      Firmar para continuar
                    </CTAButton>
                  </div>
                )}
              </GlassCard>
            </main>
          </div>
        </div>
      </Section>
    </div>
  )
}
