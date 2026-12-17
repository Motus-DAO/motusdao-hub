import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  buildAcademyPaymentRows,
  filterAcademyPaymentRows,
  summarizeAcademyPayments,
  type AcademyPaymentCourse,
  type AcademyPaymentEnrollmentInput,
  type AcademyPaymentOrderInput,
  type AcademyPaymentUser,
} from './academy-payments'

const USER: AcademyPaymentUser = {
  id: 'user_1',
  email: 'psicologo@example.com',
  eoaAddress: '0x1111111111111111111111111111111111111111',
  profile: { nombre: 'Ana', apellido: 'Pérez' },
}

const COURSE: AcademyPaymentCourse = {
  id: 'course_praxis',
  title: '03 — Praxis',
  slug: '03-praxis',
  billingInterval: 'one_time',
  isFree: false,
  priceAmount: '258.59',
}

const MONTHLY: AcademyPaymentCourse = {
  id: 'course_membership',
  title: 'Práctica Digital',
  slug: 'practica-digital',
  billingInterval: 'monthly',
  isFree: false,
  priceAmount: '20',
}

function enrollment(
  overrides: Partial<AcademyPaymentEnrollmentInput> = {}
): AcademyPaymentEnrollmentInput {
  return {
    id: 'enr_1',
    userId: USER.id,
    courseId: COURSE.id,
    progress: 40,
    completed: false,
    purchasedAt: new Date('2026-08-06T10:25:00.000Z'),
    accessExpiresAt: null,
    stripeSubscriptionId: null,
    user: USER,
    course: COURSE,
    ...overrides,
  }
}

function paidOrder(
  overrides: Partial<AcademyPaymentOrderInput> = {}
): AcademyPaymentOrderInput {
  return {
    id: 'order_1',
    userId: USER.id,
    status: 'paid',
    currency: 'MXN',
    totalAmount: '258.59',
    createdAt: new Date('2026-08-06T10:25:00.000Z'),
    user: USER,
    items: [
      {
        type: 'course',
        description: '03 — Praxis',
        courseId: COURSE.id,
        course: COURSE,
      },
    ],
    ...overrides,
  }
}

const NOW = new Date('2026-12-11T18:00:00.000Z')

describe('Admin · Academy payments', () => {
  it('joins a paid enrollment with its Stripe order (active, amount from order)', () => {
    const rows = buildAcademyPaymentRows({
      enrollments: [enrollment()],
      paidOrders: [paidOrder()],
      now: NOW,
    })

    assert.equal(rows.length, 1)
    assert.equal(rows[0].access, 'active')
    assert.equal(rows[0].provider, 'stripe')
    assert.equal(rows[0].orderId, 'order_1')
    assert.equal(rows[0].amount, '258.59')
    assert.equal(rows[0].currency, 'MXN')
    assert.equal(rows[0].userName, 'Ana Pérez')
  })

  it('flags an expired monthly membership instead of showing it as paid access', () => {
    const rows = buildAcademyPaymentRows({
      enrollments: [
        enrollment({
          id: 'enr_membership',
          courseId: MONTHLY.id,
          course: MONTHLY,
          purchasedAt: new Date('2026-10-01T00:00:00.000Z'),
          accessExpiresAt: new Date('2026-11-01T00:00:00.000Z'),
          stripeSubscriptionId: 'sub_123',
        }),
      ],
      paidOrders: [],
      now: NOW,
    })

    assert.equal(rows.length, 1)
    assert.equal(rows[0].access, 'expired')
    assert.equal(rows[0].provider, 'stripe')
  })

  it('keeps a monthly membership active while accessExpiresAt is in the future', () => {
    const rows = buildAcademyPaymentRows({
      enrollments: [
        enrollment({
          id: 'enr_membership',
          courseId: MONTHLY.id,
          course: MONTHLY,
          accessExpiresAt: new Date('2027-01-01T00:00:00.000Z'),
          stripeSubscriptionId: 'sub_123',
        }),
      ],
      paidOrders: [],
      now: NOW,
    })

    assert.equal(rows[0].access, 'active')
  })

  it('shows a Stripe charge with no enrollment as "missing" (fulfillment gap)', () => {
    const rows = buildAcademyPaymentRows({
      enrollments: [],
      paidOrders: [paidOrder({ id: 'order_orphan' })],
      now: NOW,
    })

    assert.equal(rows.length, 1)
    assert.equal(rows[0].enrollmentId, null)
    assert.equal(rows[0].access, 'missing')
    assert.equal(rows[0].orderId, 'order_orphan')
    assert.equal(rows[0].amount, '258.59')
  })

  it('surfaces a paid guest order before the buyer activates an account', () => {
    const rows = buildAcademyPaymentRows({
      enrollments: [],
      paidOrders: [
        paidOrder({
          id: 'order_guest',
          userId: null,
          user: null,
          guestEmail: 'Invitado@Example.com',
        }),
      ],
      now: NOW,
    })

    assert.equal(rows.length, 1)
    assert.equal(rows[0].userId, null)
    assert.equal(rows[0].email, 'invitado@example.com')
    assert.equal(rows[0].eoaAddress, '')
    assert.equal(rows[0].access, 'missing')
    assert.equal(rows[0].orderId, 'order_guest')
    assert.equal(summarizeAcademyPayments(rows).paidBuyers, 1)
  })

  it('labels an access-only enrollment (QA/admin comp) without inventing a charge', () => {
    const rows = buildAcademyPaymentRows({
      enrollments: [enrollment({ id: 'enr_comp', purchasedAt: new Date('2026-07-08T00:00:00.000Z') })],
      paidOrders: [],
      now: NOW,
    })

    assert.equal(rows.length, 1)
    assert.equal(rows[0].provider, 'none')
    assert.equal(rows[0].amount, null)
    assert.equal(rows[0].access, 'active')

    const summary = summarizeAcademyPayments(rows)
    assert.equal(summary.paidBuyers, 0, 'a comp is access, not a buyer')
    assert.equal(summary.paidEnrollments, 1)
  })

  it('never lists an unpaid enrollment', () => {
    const rows = buildAcademyPaymentRows({
      enrollments: [enrollment({ purchasedAt: null })],
      paidOrders: [],
      now: NOW,
    })

    assert.equal(rows.length, 0)
  })

  it('summarizes unique buyers, access states and revenue per currency', () => {
    const otherUser: AcademyPaymentUser = {
      id: 'user_2',
      email: 'otro@example.com',
      eoaAddress: '0x2222222222222222222222222222222222222222',
      profile: null,
    }
    const rows = buildAcademyPaymentRows({
      enrollments: [
        enrollment(),
        enrollment({
          id: 'enr_expired',
          userId: otherUser.id,
          user: otherUser,
          courseId: MONTHLY.id,
          course: MONTHLY,
          accessExpiresAt: new Date('2026-11-01T00:00:00.000Z'),
          stripeSubscriptionId: 'sub_456',
        }),
      ],
      paidOrders: [
        paidOrder(),
        paidOrder({
          id: 'order_usd',
          userId: otherUser.id,
          user: otherUser,
          currency: 'USD',
          totalAmount: '15',
          items: [
            {
              type: 'course',
              description: 'Escucha clínica',
              courseId: 'course_escucha',
              course: {
                id: 'course_escucha',
                title: 'Escucha clínica',
                slug: 'escucha-clinica',
                billingInterval: 'one_time',
                isFree: false,
                priceAmount: '15',
              },
            },
          ],
        }),
      ],
      now: NOW,
    })

    const summary = summarizeAcademyPayments(rows)
    assert.equal(summary.paidBuyers, 2)
    assert.equal(summary.paidEnrollments, 3)
    assert.equal(summary.active, 1)
    assert.equal(summary.expired, 1)
    assert.equal(summary.missing, 1)
    assert.deepEqual(summary.revenue, [
      { currency: 'MXN', amount: 258.59 },
      { currency: 'USD', amount: 15 },
    ])
  })

  it('filters by search, status and course without mutating rows', () => {
    const rows = buildAcademyPaymentRows({
      enrollments: [enrollment()],
      paidOrders: [paidOrder()],
      now: NOW,
    })

    assert.equal(filterAcademyPaymentRows(rows, { search: 'ana' }).length, 1)
    assert.equal(filterAcademyPaymentRows(rows, { search: '0x1111' }).length, 1)
    assert.equal(filterAcademyPaymentRows(rows, { search: 'praxis' }).length, 1)
    assert.equal(filterAcademyPaymentRows(rows, { search: 'nadie' }).length, 0)
    assert.equal(filterAcademyPaymentRows(rows, { status: 'expired' }).length, 0)
    assert.equal(filterAcademyPaymentRows(rows, { status: 'active' }).length, 1)
    assert.equal(
      filterAcademyPaymentRows(rows, { courseId: 'course_other' }).length,
      0
    )
  })
})
