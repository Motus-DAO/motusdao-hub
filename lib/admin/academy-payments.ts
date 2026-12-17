import {
  normalizeBillingInterval,
  type CourseBillingInterval,
} from '@/lib/academy/enrollment-access'
import { courseRequiresPayment } from '@/lib/academy/course-pricing'

export type AcademyPaymentAccess = 'active' | 'expired' | 'missing'
export type AcademyPaymentProvider = 'stripe' | 'manual' | 'none'

export type AcademyPaymentUser = {
  id: string
  email: string
  eoaAddress: string
  profile: { nombre: string; apellido: string } | null
}

export type AcademyPaymentCourse = {
  id: string
  title: string
  slug: string
  billingInterval: string | null
  isFree: boolean
  priceAmount: { toString(): string } | string | number | null
}

export type AcademyPaymentEnrollmentInput = {
  id: string
  userId: string
  courseId: string
  progress: number
  completed: boolean
  purchasedAt: Date | null
  accessExpiresAt: Date | null
  stripeSubscriptionId: string | null
  user: AcademyPaymentUser
  course: AcademyPaymentCourse
}

export type AcademyPaymentOrderInput = {
  id: string
  userId: string | null
  status: string
  currency: string
  totalAmount: { toString(): string } | string | number
  createdAt: Date
  user: AcademyPaymentUser | null
  guestEmail?: string | null
  items: Array<{
    type: string
    description: string
    courseId: string | null
    course: AcademyPaymentCourse | null
  }>
}

export type AcademyPaymentRow = {
  key: string
  enrollmentId: string | null
  orderId: string | null
  userId: string | null
  userName: string | null
  email: string
  eoaAddress: string
  courseId: string
  courseTitle: string
  courseSlug: string
  billingInterval: CourseBillingInterval
  purchasedAt: string | null
  accessExpiresAt: string | null
  stripeSubscriptionId: string | null
  progress: number
  completed: boolean
  amount: string | null
  currency: string | null
  provider: AcademyPaymentProvider
  orderStatus: string | null
  access: AcademyPaymentAccess
}

export type AcademyPaymentSummary = {
  paidBuyers: number
  paidEnrollments: number
  active: number
  expired: number
  missing: number
  revenue: Array<{ currency: string; amount: number }>
}

function rowKey(userId: string, courseId: string): string {
  return `${userId}:${courseId}`
}

function displayName(user: AcademyPaymentUser): string | null {
  const name = [user.profile?.nombre, user.profile?.apellido]
    .filter(Boolean)
    .join(' ')
    .trim()
  return name || null
}

function amountString(value: { toString(): string } | string | number | null): string | null {
  if (value == null) return null
  return value.toString()
}

function accessFor(
  enrollment: Pick<
    AcademyPaymentEnrollmentInput,
    'purchasedAt' | 'accessExpiresAt'
  >,
  course: AcademyPaymentCourse,
  now: Date
): AcademyPaymentAccess {
  if (!courseRequiresPayment(course)) return 'active'

  const monthly = normalizeBillingInterval(course.billingInterval) === 'monthly'
  if (monthly) {
    if (!enrollment.accessExpiresAt) return 'missing'
    return new Date(enrollment.accessExpiresAt) > now ? 'active' : 'expired'
  }

  return enrollment.purchasedAt ? 'active' : 'expired'
}

/**
 * Merge enrollments and paid course orders into one operator-facing list.
 *
 * - Enrollment-only rows = access granted without a Stripe order (QA/admin comps).
 * - Order-only rows = Stripe charged but no enrollment (fulfillment gap → "missing").
 */
export function buildAcademyPaymentRows(input: {
  enrollments: AcademyPaymentEnrollmentInput[]
  paidOrders: AcademyPaymentOrderInput[]
  now?: Date
}): AcademyPaymentRow[] {
  const now = input.now ?? new Date()
  const rows = new Map<string, AcademyPaymentRow>()

  for (const enrollment of input.enrollments) {
    // Defensive: callers should pre-filter, but never list an unpaid enrollment.
    if (!enrollment.purchasedAt) continue

    const key = rowKey(enrollment.userId, enrollment.courseId)
    rows.set(key, {
      key,
      enrollmentId: enrollment.id,
      orderId: null,
      userId: enrollment.userId,
      userName: displayName(enrollment.user),
      email: enrollment.user.email,
      eoaAddress: enrollment.user.eoaAddress,
      courseId: enrollment.courseId,
      courseTitle: enrollment.course.title,
      courseSlug: enrollment.course.slug,
      billingInterval: normalizeBillingInterval(enrollment.course.billingInterval),
      purchasedAt: enrollment.purchasedAt.toISOString(),
      accessExpiresAt: enrollment.accessExpiresAt?.toISOString() ?? null,
      stripeSubscriptionId: enrollment.stripeSubscriptionId,
      progress: enrollment.progress,
      completed: enrollment.completed,
      amount: null,
      currency: null,
      provider: enrollment.stripeSubscriptionId ? 'stripe' : 'none',
      orderStatus: null,
      access: accessFor(enrollment, enrollment.course, now),
    })
  }

  for (const order of input.paidOrders) {
    for (const item of order.items) {
      if (item.type !== 'course' || !item.courseId) continue

      const key = order.userId
        ? rowKey(order.userId, item.courseId)
        : `guest:${order.id}:${item.courseId}`
      const existing = rows.get(key)
      const course = item.course

      if (existing) {
        // An order wins over an access-only row for amount/provider metadata.
        if (!existing.orderId) {
          existing.orderId = order.id
          existing.orderStatus = order.status
          existing.amount = amountString(order.totalAmount)
          existing.currency = order.currency.toUpperCase()
          existing.provider = 'stripe'
        }
        continue
      }

      rows.set(key, {
        key,
        enrollmentId: null,
        orderId: order.id,
        userId: order.userId,
        userName: order.user ? displayName(order.user) : null,
        email: order.user?.email ?? order.guestEmail?.trim().toLowerCase() ?? 'Sin correo',
        eoaAddress: order.user?.eoaAddress ?? '',
        courseId: item.courseId,
        courseTitle: course?.title ?? item.description,
        courseSlug: course?.slug ?? '',
        billingInterval: normalizeBillingInterval(course?.billingInterval),
        purchasedAt: order.createdAt.toISOString(),
        accessExpiresAt: null,
        stripeSubscriptionId: null,
        progress: 0,
        completed: false,
        amount: amountString(order.totalAmount),
        currency: order.currency.toUpperCase(),
        provider: 'stripe',
        orderStatus: order.status,
        access: 'missing',
      })
    }
  }

  return Array.from(rows.values()).sort((a, b) => {
    const left = a.purchasedAt ?? ''
    const right = b.purchasedAt ?? ''
    if (left !== right) return right.localeCompare(left)
    return a.email.localeCompare(b.email)
  })
}

export function summarizeAcademyPayments(
  rows: AcademyPaymentRow[]
): AcademyPaymentSummary {
  const buyers = new Set<string>()
  const revenue = new Map<string, number>()
  let active = 0
  let expired = 0
  let missing = 0

  for (const row of rows) {
    // "Buyers" means an actual charge, not a QA/admin comp with access only.
    if (row.provider === 'stripe') buyers.add(row.userId ?? row.key)
    if (row.access === 'active') active += 1
    else if (row.access === 'expired') expired += 1
    else missing += 1

    if (row.amount && row.currency) {
      const amount = Number.parseFloat(row.amount)
      if (Number.isFinite(amount)) {
        revenue.set(row.currency, (revenue.get(row.currency) ?? 0) + amount)
      }
    }
  }

  return {
    paidBuyers: buyers.size,
    paidEnrollments: rows.length,
    active,
    expired,
    missing,
    revenue: Array.from(revenue.entries())
      .map(([currency, amount]) => ({ currency, amount: Math.round(amount * 100) / 100 }))
      .sort((a, b) => a.currency.localeCompare(b.currency)),
  }
}

export function filterAcademyPaymentRows(
  rows: AcademyPaymentRow[],
  filters: { search?: string; status?: string; courseId?: string }
): AcademyPaymentRow[] {
  const search = filters.search?.trim().toLowerCase() ?? ''
  const status = filters.status ?? 'all'

  return rows.filter((row) => {
    if (filters.courseId && row.courseId !== filters.courseId) return false
    if (status !== 'all' && row.access !== status) return false
    if (!search) return true

    return (
      row.email.toLowerCase().includes(search) ||
      (row.userName ?? '').toLowerCase().includes(search) ||
      row.eoaAddress.toLowerCase().includes(search) ||
      row.courseTitle.toLowerCase().includes(search) ||
      row.courseSlug.toLowerCase().includes(search) ||
      (row.stripeSubscriptionId ?? '').toLowerCase().includes(search)
    )
  })
}
