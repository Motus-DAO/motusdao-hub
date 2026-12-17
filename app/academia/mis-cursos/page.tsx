'use client'

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AlertTriangle, BookOpen, Clock, Loader2, Play, X } from 'lucide-react'
import { CTAButton } from '@/components/ui/CTAButton'
import { GlassCard } from '@/components/ui/GlassCard'
import { GradientText } from '@/components/ui/GradientText'
import { Section } from '@/components/ui/Section'
import { CourseProgressBar } from '@/components/academy/CourseProgressBar'
import { PassportShelf } from '@/components/academy/PassportShelf'
import { useAcademyData } from '@/components/academy/useAcademyData'
import { authFetch } from '@/lib/auth/client'
import { useSiweSession } from '@/lib/auth/use-siwe-session'
import { fetchLessonProgress } from '@/lib/academy/lesson-progress'
import {
  courseDuration,
  courseLessonCount,
  firstLessonSlug,
  getOrderedLessons,
  type EnrollmentSummary,
  type PublicCourse,
} from '@/lib/academy/public-course'
import { useWallet } from '@/lib/wallet'

type NextLesson = { slug: string; title: string }

function MyCoursesHeading() {
  return (
    <div className="max-w-2xl">
      <GradientText as="h1" className="text-3xl font-bold sm:text-4xl">
        Mis cursos
      </GradientText>
      <p className="mt-2 text-sm text-muted-foreground sm:text-base">
        Tu aprendizaje, en un solo lugar.
      </p>
    </div>
  )
}

function MyCoursesFrame({ children }: { children: ReactNode }) {
  return (
    <Section padding="md">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">{children}</div>
    </Section>
  )
}

function MyCoursesGate({
  children,
  title,
}: {
  children: ReactNode
  title?: string
}) {
  return (
    <MyCoursesFrame>
      <MyCoursesHeading />
      <GlassCard className="mt-8 p-6 sm:p-8">
        {title ? <h2 className="text-lg font-semibold">{title}</h2> : null}
        {children}
      </GlassCard>
    </MyCoursesFrame>
  )
}

function isCourseActive(course: PublicCourse, enrollment: EnrollmentSummary): boolean {
  if (course.billingInterval === 'monthly') return Boolean(enrollment.paid)
  return true
}

function rankCourse(course: PublicCourse, enrollment: EnrollmentSummary): number {
  if (!isCourseActive(course, enrollment)) return 3
  if (enrollment.completed) return 2
  if (enrollment.progress > 0) return 0
  return 1
}

export default function AcademiaMisCursosPage() {
  const router = useRouter()
  const { ready, authenticated, login } = useWallet()
  const { sessionState, signing, signError, signIn, isSessionReady, sessionUserId } =
    useSiweSession()
  const {
    courses,
    enrollmentsByCourseId,
    currentUserId,
    enrollmentsResolved,
    loading,
    error,
    reload,
  } = useAcademyData()

  const [cancelModal, setCancelModal] = useState<{
    enrollment: EnrollmentSummary
    course: PublicCourse
  } | null>(null)
  const [cancelingEnrollmentId, setCancelingEnrollmentId] = useState<string | null>(null)
  const [subscriptionNotice, setSubscriptionNotice] = useState<string | null>(null)
  const [nextLessonByCourseId, setNextLessonByCourseId] = useState<Map<string, NextLesson>>(new Map())

  const myCourses = useMemo(
    () =>
      courses
        .filter((course) => {
          const enrollment = enrollmentsByCourseId.get(course.id)
          if (!enrollment) return false
          if (course.billingInterval === 'monthly') {
            return Boolean(enrollment.stripeSubscriptionId || enrollment.purchasedAt)
          }
          return Boolean(enrollment.paid)
        })
        .sort((a, b) => {
          const aEnrollment = enrollmentsByCourseId.get(a.id)!
          const bEnrollment = enrollmentsByCourseId.get(b.id)!
          return (
            rankCourse(a, aEnrollment) - rankCourse(b, bEnrollment) ||
            bEnrollment.progress - aEnrollment.progress ||
            a.title.localeCompare(b.title, 'es')
          )
        }),
    [courses, enrollmentsByCourseId]
  )

  const sessionMismatch = Boolean(
    sessionUserId && currentUserId && sessionUserId !== currentUserId
  )
  const shouldRedirectToCatalog =
    isSessionReady &&
    Boolean(sessionUserId) &&
    sessionUserId === currentUserId &&
    enrollmentsResolved &&
    !loading &&
    !error &&
    myCourses.length === 0

  useEffect(() => {
    if (shouldRedirectToCatalog) router.replace('/academia')
  }, [shouldRedirectToCatalog, router])

  useEffect(() => {
    if (!isSessionReady) {
      setNextLessonByCourseId(new Map())
      return
    }

    const controller = new AbortController()
    const inProgress = myCourses.filter((course) => {
      const enrollment = enrollmentsByCourseId.get(course.id)
      return Boolean(
        enrollment &&
          isCourseActive(course, enrollment) &&
          !enrollment.completed &&
          enrollment.progress > 0
      )
    })

    if (inProgress.length === 0) {
      setNextLessonByCourseId(new Map())
      return
    }

    void Promise.all(
      inProgress.map(async (course) => {
        const enrollment = enrollmentsByCourseId.get(course.id)
        if (!enrollment) return null
        try {
          const progress = await fetchLessonProgress(enrollment.id, controller.signal)
          const completedIds = new Set(progress.completedLessonIds)
          const nextLesson = getOrderedLessons(course).find((lesson) => !completedIds.has(lesson.id))
          return nextLesson
            ? ([course.id, { slug: nextLesson.slug, title: nextLesson.title }] as const)
            : null
        } catch {
          return null
        }
      })
    ).then((entries) => {
      if (controller.signal.aborted) return
      setNextLessonByCourseId(
        new Map(
          entries.filter(
            (entry): entry is readonly [string, NextLesson] => entry !== null
          )
        )
      )
    })

    return () => controller.abort()
  }, [isSessionReady, myCourses, enrollmentsByCourseId])

  const inProgressCount = myCourses.filter((course) => {
    const enrollment = enrollmentsByCourseId.get(course.id)
    return Boolean(
      enrollment && isCourseActive(course, enrollment) && !enrollment.completed && enrollment.progress > 0
    )
  }).length
  const completedCount = myCourses.filter(
    (course) => enrollmentsByCourseId.get(course.id)?.completed
  ).length

  const openCancelModal = (enrollment: EnrollmentSummary, course: PublicCourse) => {
    setCancelModal({ enrollment, course })
  }

  const handleCancelSubscription = async (enrollment: EnrollmentSummary) => {
    if (!currentUserId) {
      setSubscriptionNotice('Inicia sesión para cancelar tu membresía.')
      return
    }
    if (!enrollment.stripeSubscriptionId) {
      setSubscriptionNotice('Esta membresía aún no tiene una suscripción de Stripe enlazada.')
      return
    }

    setSubscriptionNotice(null)
    setCancelingEnrollmentId(enrollment.id)
    try {
      const response = await authFetch('/api/stripe/subscriptions/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: currentUserId, enrollmentId: enrollment.id }),
      })
      const body = (await response.json().catch(() => ({}))) as { message?: string; error?: string }
      if (!response.ok) throw new Error(body.error || 'No se pudo cancelar la suscripción')
      setSubscriptionNotice(body.message || 'Tu membresía se cancelará al final del periodo actual.')
      reload()
    } catch (cancelError) {
      setSubscriptionNotice(
        cancelError instanceof Error ? cancelError.message : 'No se pudo cancelar la suscripción'
      )
    } finally {
      setCancelingEnrollmentId(null)
      setCancelModal(null)
    }
  }

  if (!ready || sessionState === 'loading') {
    return (
      <MyCoursesFrame>
        <MyCoursesHeading />
        <GlassCard className="mt-8 flex min-h-48 items-center justify-center text-muted-foreground">
          <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Cargando tu cuenta...
        </GlassCard>
      </MyCoursesFrame>
    )
  }

  if (!authenticated) {
    return (
      <MyCoursesGate>
        <p className="text-sm text-muted-foreground sm:text-base">
          Inicia sesión para ver tus cursos.
        </p>
        <div className="mt-5">
          <CTAButton type="button" onClick={() => void login().catch(() => undefined)} disabled={!ready}>
            Iniciar sesión
          </CTAButton>
        </div>
      </MyCoursesGate>
    )
  }

  if (!isSessionReady) {
    return (
      <MyCoursesGate>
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
      </MyCoursesGate>
    )
  }

  if (sessionMismatch || loading || !enrollmentsResolved || !currentUserId) {
    return (
      <MyCoursesFrame>
        <MyCoursesHeading />
        <GlassCard className="mt-8 flex min-h-64 items-center justify-center text-muted-foreground">
          <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Cargando tus cursos...
        </GlassCard>
      </MyCoursesFrame>
    )
  }

  if (error) {
    return (
      <MyCoursesFrame>
        <MyCoursesHeading />
        <GlassCard className="mt-8 flex min-h-64 flex-col items-center justify-center p-8 text-center">
          <h2 className="font-semibold">No pudimos cargar tus cursos</h2>
          <p className="mb-5 mt-2 text-sm text-muted-foreground">{error}</p>
          <CTAButton onClick={reload}>Reintentar</CTAButton>
        </GlassCard>
      </MyCoursesFrame>
    )
  }

  if (myCourses.length === 0) {
    return (
      <MyCoursesFrame>
        <MyCoursesHeading />
        <GlassCard className="mt-8 flex min-h-48 items-center justify-center gap-2 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" /> Llevándote al catálogo...
        </GlassCard>
      </MyCoursesFrame>
    )
  }

  return (
    <MyCoursesFrame>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <MyCoursesHeading />
        <Link
          href="/academia"
          className="text-sm font-medium text-mauve-300 underline-offset-2 hover:underline"
        >
          Explorar catálogo
        </Link>
      </div>

      <p className="mt-3 text-sm text-muted-foreground">
        {myCourses.length} {myCourses.length === 1 ? 'curso' : 'cursos'}
        {inProgressCount > 0 ? ` · ${inProgressCount} en curso` : ''}
        {completedCount > 0 ? ` · ${completedCount} completado${completedCount === 1 ? '' : 's'}` : ''}
      </p>

      {subscriptionNotice ? (
        <p className="mt-4 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-muted-foreground">
          {subscriptionNotice}
        </p>
      ) : null}

      <div className="mt-8">
        <PassportShelf key={sessionUserId ?? 'anonymous'} />
      </div>

      <div className="mt-2 grid grid-cols-1 gap-4 md:grid-cols-2">
        {myCourses.map((course) => {
          const enrollment = enrollmentsByCourseId.get(course.id)!
          const active = isCourseActive(course, enrollment)
          const isMonthly = course.billingInterval === 'monthly'
          const isCancellationScheduled = isMonthly && enrollment.cancelAtPeriodEnd === true
          const nextLesson = nextLessonByCourseId.get(course.id) ?? null
          const lessonSlug = nextLesson?.slug ?? firstLessonSlug(course)
          const href = !active
            ? `/academia/${course.slug}`
            : lessonSlug
              ? `/academia/${course.slug}/leccion/${lessonSlug}`
              : `/academia/${course.slug}`
          const ctaLabel = !active
            ? 'Renovar membresía'
            : enrollment.completed
              ? 'Repasar'
              : enrollment.progress > 0
                ? 'Continuar'
                : 'Empezar'

          return (
            <GlassCard key={course.id} className="overflow-hidden">
              <Link href={`/academia/${course.slug}`} className="block">
                <div
                  role="img"
                  aria-label={course.title}
                  className="relative flex aspect-[16/9] items-center justify-center bg-gradient-to-br from-mauve-500/20 to-iris-500/20 bg-cover bg-center"
                  style={course.imageUrl ? { backgroundImage: `url(${course.imageUrl})` } : undefined}
                >
                  {!course.imageUrl ? (
                    <div className="flex h-16 w-16 items-center justify-center rounded-lg bg-mauve-500/80">
                      <Play className="h-8 w-8 text-white" />
                    </div>
                  ) : null}
                </div>
              </Link>

              <div className="p-4 sm:p-5">
                <Link href={`/academia/${course.slug}`} className="block">
                  <h2 className="text-lg font-semibold leading-tight sm:text-xl">{course.title}</h2>
                </Link>
                <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{course.summary}</p>

                <div className="mt-3 flex flex-wrap gap-3 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" />
                    {courseDuration(course) || '—'}
                    {courseDuration(course) > 0 && ' min'}
                  </span>
                  <span className="flex items-center gap-1">
                    <BookOpen className="h-3.5 w-3.5" />
                    {courseLessonCount(course)} lecciones
                  </span>
                </div>

                <CourseProgressBar
                  progress={enrollment.progress}
                  completed={enrollment.completed}
                  compact
                  label="Tu progreso"
                  completeMessage="¡Curso completado!"
                  className="mt-4"
                />

                {!enrollment.completed && active && nextLesson ? (
                  <p className="mt-3 text-xs text-muted-foreground">
                    Siguiente: <span className="text-foreground">{nextLesson.title}</span>
                  </p>
                ) : null}

                <div className="mt-4 flex flex-col gap-2">
                  <CTAButton asChild size="md" className="w-full gap-2">
                    <Link href={href}>
                      <Play className="h-4 w-4" />
                      {ctaLabel}
                    </Link>
                  </CTAButton>
                  {isMonthly && active ? (
                    <button
                      type="button"
                      onClick={() => openCancelModal(enrollment, course)}
                      disabled={cancelingEnrollmentId === enrollment.id || isCancellationScheduled}
                      className="self-start text-xs text-amber-300/80 underline-offset-2 transition hover:text-amber-200 hover:underline disabled:cursor-default disabled:no-underline disabled:opacity-60"
                    >
                      {isCancellationScheduled
                        ? 'Cancelación programada'
                        : cancelingEnrollmentId === enrollment.id
                          ? 'Cancelando...'
                          : 'Cancelar membresía'}
                    </button>
                  ) : null}
                  {isMonthly && !active ? (
                    <p className="text-xs text-amber-300/80">Membresía inactiva</p>
                  ) : null}
                </div>
              </div>
            </GlassCard>
          )
        })}
      </div>

      {cancelModal ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={() => setCancelModal(null)}
        >
          <GlassCard
            className="relative w-full max-w-lg border-white/20 p-6 sm:p-7"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setCancelModal(null)}
              className="absolute right-3 top-3 rounded-md p-2 text-muted-foreground transition hover:bg-white/10 hover:text-foreground"
              aria-label="Cerrar modal"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="mb-4 flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-500/20 text-amber-300">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-xl font-bold">Cancelar membresía</h3>
                <p className="text-sm text-muted-foreground">Se aplicará al final del periodo actual.</p>
              </div>
            </div>

            <div className="rounded-lg border border-white/10 bg-white/5 p-3 text-sm">
              <p className="font-medium">{cancelModal.course.title}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Mantendrás acceso hasta la fecha de expiración ya registrada.
              </p>
            </div>

            {cancelModal.enrollment.cancelAtPeriodEnd ? (
              <p className="mt-3 rounded-lg border border-amber-400/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                Esta membresía ya tiene cancelación programada.
              </p>
            ) : null}

            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <CTAButton variant="secondary" onClick={() => setCancelModal(null)}>
                Conservar membresía
              </CTAButton>
              <CTAButton
                onClick={() => void handleCancelSubscription(cancelModal.enrollment)}
                disabled={
                  cancelingEnrollmentId === cancelModal.enrollment.id ||
                  cancelModal.enrollment.cancelAtPeriodEnd === true
                }
              >
                {cancelModal.enrollment.cancelAtPeriodEnd === true
                  ? 'Cancelación ya programada'
                  : cancelingEnrollmentId === cancelModal.enrollment.id
                    ? 'Cancelando...'
                    : 'Confirmar cancelación'}
              </CTAButton>
            </div>
          </GlassCard>
        </div>
      ) : null}
    </MyCoursesFrame>
  )
}

