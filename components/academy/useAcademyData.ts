'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { fetchAppSession } from '@/lib/auth/client'
import { useSiweSession } from '@/lib/auth/use-siwe-session'
import type { CourseCurrency } from '@/lib/academy/course-pricing'
import { isPublicCatalogCourse } from '@/lib/academy/public-catalog'
import {
  fetchPublishedCourses,
  fetchUserEnrollments,
  type EnrollmentSummary,
  type PublicCourse,
} from '@/lib/academy/public-course'
import { sortRouteBlockCourses } from '@/lib/academy/route-blocks'

const DISPLAY_CURRENCY_KEY = 'academy-display-currency'

export function useAcademyData() {
  const { isSessionReady, sessionUserId } = useSiweSession()
  const [courses, setCourses] = useState<PublicCourse[]>([])
  const [enrollmentsByCourseId, setEnrollmentsByCourseId] = useState<Map<string, EnrollmentSummary>>(
    () => new Map()
  )
  const [currentUserId, setCurrentUserId] = useState<string | null>(null)
  const [enrollmentsResolved, setEnrollmentsResolved] = useState(false)
  const [loading, setLoading] = useState(true)
  const [resolved, setResolved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [usdToMxn, setUsdToMxn] = useState<number | null>(null)
  const [displayCurrency, setDisplayCurrency] = useState<CourseCurrency>('USD')

  useEffect(() => {
    try {
      const currency = window.localStorage.getItem(DISPLAY_CURRENCY_KEY)
      if (currency === 'MXN' || currency === 'USD') setDisplayCurrency(currency)
    } catch {
      // keep USD default
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    void fetch('/api/fx/usd-mxn')
      .then(async (response) => {
        if (!response.ok) return
        const body = (await response.json()) as { rate?: number }
        if (!cancelled && body.rate && body.rate > 0) setUsdToMxn(body.rate)
      })
      .catch(() => {
        // Keep base-currency-only labels if FX fails.
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)

    fetchPublishedCourses(controller.signal, { force: true })
      .then((data) => {
        if (controller.signal.aborted) return
        setCourses(sortRouteBlockCourses(data))
        setResolved(true)
      })
      .catch((fetchError) => {
        if (controller.signal.aborted) return
        if (fetchError instanceof DOMException && fetchError.name === 'AbortError') return
        setCourses([])
        setError(fetchError instanceof Error ? fetchError.message : 'No se pudieron cargar los cursos')
        setResolved(true)
      })
      .finally(() => {
        if (controller.signal.aborted) return
        setLoading(false)
      })

    return () => controller.abort()
  }, [reloadKey])

  useEffect(() => {
    const controller = new AbortController()
    setEnrollmentsResolved(false)

    if (!isSessionReady) {
      setCurrentUserId(null)
      setEnrollmentsByCourseId(new Map())
      setEnrollmentsResolved(true)
      return () => controller.abort()
    }

    fetchAppSession()
      .then((session) => {
        if (controller.signal.aborted) return []
        if (!session.userId) {
          setCurrentUserId(null)
          setEnrollmentsByCourseId(new Map())
          return []
        }
        setCurrentUserId(session.userId)
        return fetchUserEnrollments(session.userId, controller.signal, { force: true })
      })
      .then((enrollments) => {
        if (controller.signal.aborted || !enrollments) return
        const next = new Map<string, EnrollmentSummary>()
        for (const enrollment of enrollments) {
          next.set(enrollment.courseId, enrollment)
        }
        setEnrollmentsByCourseId(next)
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setCurrentUserId(null)
          setEnrollmentsByCourseId(new Map())
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setEnrollmentsResolved(true)
      })

    return () => controller.abort()
  }, [isSessionReady, reloadKey, sessionUserId])

  const catalogCourses = useMemo(
    () => sortRouteBlockCourses(courses.filter(isPublicCatalogCourse)),
    [courses]
  )

  const setCurrencyPreference = useCallback((currency: CourseCurrency) => {
    setDisplayCurrency(currency)
    try {
      window.localStorage.setItem(DISPLAY_CURRENCY_KEY, currency)
    } catch {
      // ignore storage failures
    }
  }, [])

  const reload = useCallback(() => setReloadKey((value) => value + 1), [])

  return {
    courses,
    catalogCourses,
    enrollmentsByCourseId,
    currentUserId,
    enrollmentsResolved,
    loading,
    resolved,
    error,
    reload,
    usdToMxn,
    displayCurrency,
    setCurrencyPreference,
  }
}
