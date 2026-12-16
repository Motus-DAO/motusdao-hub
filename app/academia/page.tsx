'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { motion } from 'framer-motion'
import { BookOpen, CheckCircle2, Clock, GraduationCap, Loader2, Play } from 'lucide-react'
import { CTAButton } from '@/components/ui/CTAButton'
import { GlassCard } from '@/components/ui/GlassCard'
import { GradientText } from '@/components/ui/GradientText'
import { Section } from '@/components/ui/Section'
import { useAcademyData } from '@/components/academy/useAcademyData'
import { courseDuration, courseLessonCount } from '@/lib/academy/public-course'
import { formatCoursePriceInCurrency } from '@/lib/academy/course-pricing'

function currencyToggleClass(active: boolean) {
  return `rounded-md px-3 py-1.5 text-xs font-semibold transition sm:text-sm ${
    active
      ? 'bg-mauve-500/25 text-mauve-200 ring-1 ring-mauve-400/40'
      : 'text-muted-foreground hover:bg-white/5 hover:text-foreground'
  }`
}

export default function AcademiaPage() {
  const {
    catalogCourses,
    enrollmentsByCourseId,
    loading,
    resolved,
    error,
    reload,
    usdToMxn,
    displayCurrency,
    setCurrencyPreference,
  } = useAcademyData()

  useEffect(() => {
    if (window.location.hash === '#mis-cursos') {
      window.location.replace('/academia/mis-cursos')
    }
  }, [])

  const enrolledCatalogCount = catalogCourses.filter(
    (course) => enrollmentsByCourseId.get(course.id)?.paid
  ).length

  return (
    <Section padding="md">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          className="mb-8 flex flex-wrap items-end justify-between gap-4 sm:mb-10"
        >
          <div className="max-w-2xl">
            <GradientText as="h1" className="text-3xl font-bold sm:text-4xl">
              Catálogo
            </GradientText>
            <p className="mt-2 text-sm text-muted-foreground sm:text-base">
              Cursos individuales de formación clínica.
            </p>
          </div>
          {enrolledCatalogCount > 0 ? (
            <Link
              href="/academia/mis-cursos"
              className="text-sm font-medium text-mauve-300 underline-offset-2 hover:underline"
            >
              Ya tienes {enrolledCatalogCount}{' '}
              {enrolledCatalogCount === 1 ? 'curso' : 'cursos'} · Ir a Mis cursos
            </Link>
          ) : null}
        </motion.div>

        <div className="mb-5 flex flex-col gap-3 sm:mb-6 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-xl font-bold sm:text-2xl">Cursos disponibles</h2>
          <div
            role="group"
            aria-label="Moneda de precios"
            className="flex w-fit gap-1 self-start rounded-lg border border-white/10 bg-white/5 p-1 sm:self-auto"
          >
            {(['USD', 'MXN'] as const).map((currency) => (
              <button
                key={currency}
                type="button"
                onClick={() => setCurrencyPreference(currency)}
                className={currencyToggleClass(displayCurrency === currency)}
                aria-pressed={displayCurrency === currency}
              >
                {currency}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <GlassCard className="flex min-h-64 items-center justify-center text-muted-foreground">
            <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Cargando cursos...
          </GlassCard>
        ) : error ? (
          <GlassCard className="flex min-h-64 flex-col items-center justify-center p-8 text-center">
            <BookOpen className="mb-3 h-10 w-10 text-red-300" />
            <h3 className="font-semibold">No pudimos cargar la Academia</h3>
            <p className="mb-5 mt-2 text-sm text-muted-foreground">{error}</p>
            <CTAButton onClick={reload}>Reintentar</CTAButton>
          </GlassCard>
        ) : resolved && catalogCourses.length === 0 ? (
          <GlassCard className="flex min-h-64 flex-col items-center justify-center p-8 text-center">
            <GraduationCap className="mb-3 h-12 w-12 text-mauve-400" />
            <h3 className="text-lg font-semibold">Próximamente nuevos cursos</h3>
            <p className="mt-2 max-w-md text-sm text-muted-foreground">
              Estamos preparando cursos para la Academia MotusDAO. Vuelve pronto para conocer las novedades.
            </p>
          </GlassCard>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:gap-6 md:grid-cols-2 xl:grid-cols-3">
            {catalogCourses.map((course, index) => {
              const duration = courseDuration(course)
              const lessons = courseLessonCount(course)
              const enrollment = enrollmentsByCourseId.get(course.id)
              const hasAccess = Boolean(enrollment?.paid)

              return (
                <motion.div
                  key={course.id}
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.45, delay: index * 0.06 }}
                >
                  <Link href={`/academia/${course.slug}`} className="block h-full">
                    <GlassCard hover className="group h-full overflow-hidden">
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

                      <div className="p-4 sm:p-6">
                        <h3 className="text-lg font-semibold transition-colors group-hover:text-mauve-400 sm:text-xl">
                          {course.title}
                        </h3>
                        {course.instructor ? (
                          <p className="mt-1 text-xs text-muted-foreground sm:text-sm">{course.instructor}</p>
                        ) : null}
                        <p className="mt-3 line-clamp-2 text-sm text-muted-foreground">{course.summary}</p>

                        <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                          <span className="flex items-center gap-1">
                            <Clock className="h-4 w-4" />
                            {duration || '—'}
                            {duration > 0 && ' min'}
                          </span>
                          <span className="flex items-center gap-1">
                            <BookOpen className="h-4 w-4" />
                            {lessons} lecciones
                          </span>
                        </div>

                        <div className="mt-5 flex items-center justify-between gap-3 border-t border-white/10 pt-4">
                          {hasAccess ? (
                            <span className="inline-flex items-center gap-1.5 text-sm font-medium text-green-300">
                              <CheckCircle2 className="h-4 w-4" />
                              Ya tienes acceso
                            </span>
                          ) : (
                            <span className="font-semibold text-mauve-300">
                              {formatCoursePriceInCurrency(course, displayCurrency, usdToMxn)}
                            </span>
                          )}
                          <span className="rounded-lg bg-mauve-500 px-4 py-2 text-center text-sm font-medium text-white transition group-hover:bg-mauve-400">
                            Ver curso
                          </span>
                        </div>
                      </div>
                    </GlassCard>
                  </Link>
                </motion.div>
              )
            })}
          </div>
        )}
      </div>
    </Section>
  )
}
