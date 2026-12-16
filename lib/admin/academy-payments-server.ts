import { prisma } from '@/lib/prisma'
import {
  buildAcademyPaymentRows,
  summarizeAcademyPayments,
  type AcademyPaymentRow,
  type AcademyPaymentSummary,
} from './academy-payments'

/**
 * Single source of truth for the admin Academy payments view and the dashboard
 * KPI. Keeping the queries here prevents the two surfaces from drifting (e.g.
 * summing every paid order vs. one amount per person+course).
 */
export async function loadAcademyPaymentData(): Promise<{
  rows: AcademyPaymentRow[]
  summary: AcademyPaymentSummary
  courses: Array<{ id: string; title: string; slug: string }>
}> {
  const [enrollments, paidOrders, courses] = await Promise.all([
    prisma.enrollment.findMany({
      where: { purchasedAt: { not: null } },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            eoaAddress: true,
            profile: { select: { nombre: true, apellido: true } },
          },
        },
        course: {
          select: {
            id: true,
            title: true,
            slug: true,
            billingInterval: true,
            isFree: true,
            priceAmount: true,
          },
        },
      },
      orderBy: { purchasedAt: 'desc' },
    }),
    prisma.order.findMany({
      where: {
        status: 'paid',
        items: { some: { type: 'course' } },
      },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            eoaAddress: true,
            profile: { select: { nombre: true, apellido: true } },
          },
        },
        items: {
          where: { type: 'course' },
          select: {
            type: true,
            description: true,
            courseId: true,
            course: {
              select: {
                id: true,
                title: true,
                slug: true,
                billingInterval: true,
                isFree: true,
                priceAmount: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      // Academy order volume is small; a hard cap keeps the response bounded.
      take: 2_000,
    }),
    prisma.course.findMany({
      select: { id: true, title: true, slug: true },
      orderBy: { title: 'asc' },
    }),
  ])

  const rows = buildAcademyPaymentRows({ enrollments, paidOrders })

  return {
    rows,
    summary: summarizeAcademyPayments(rows),
    courses,
  }
}
