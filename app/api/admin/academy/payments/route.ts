import { NextRequest, NextResponse } from 'next/server'
import { guardAdmin } from '@/lib/auth/admin-route'
import { filterAcademyPaymentRows } from '@/lib/admin/academy-payments'
import { loadAcademyPaymentData } from '@/lib/admin/academy-payments-server'

const STATUSES = new Set(['all', 'active', 'expired', 'missing'])
const MAX_LIMIT = 100

/**
 * GET /api/admin/academy/payments
 * Operators: who paid for an Academy course/membership, how much, and whether
 * access is still active. Merges Enrollment access with paid Order rows so a
 * Stripe charge without an enrollment (fulfillment gap) is visible as "missing".
 */
export async function GET(request: NextRequest) {
  try {
    const denied = await guardAdmin(request)
    if (denied) return denied

    const { searchParams } = new URL(request.url)
    const search = searchParams.get('search') ?? ''
    const requestedStatus = searchParams.get('status') ?? 'all'
    const status = STATUSES.has(requestedStatus) ? requestedStatus : 'all'
    const courseId = searchParams.get('courseId') ?? ''
    const page = Math.max(1, Number.parseInt(searchParams.get('page') ?? '1', 10) || 1)
    const limit = Math.min(
      MAX_LIMIT,
      Math.max(1, Number.parseInt(searchParams.get('limit') ?? '25', 10) || 25)
    )

    const { rows: allRows, summary, courses } = await loadAcademyPaymentData()
    const filtered = filterAcademyPaymentRows(allRows, { search, status, courseId })
    const total = filtered.length
    const totalPages = Math.max(1, Math.ceil(total / limit))
    const safePage = Math.min(page, totalPages)
    const rows = filtered.slice((safePage - 1) * limit, safePage * limit)

    return NextResponse.json({
      rows,
      summary,
      courses,
      pagination: { page: safePage, limit, total, totalPages },
      filters: { search, status, courseId },
    })
  } catch (error) {
    console.error('[admin/academy/payments] Error:', error)
    return NextResponse.json(
      { error: 'No se pudieron cargar los pagos de Academia' },
      { status: 500 }
    )
  }
}
