import { prisma } from '@/lib/prisma'
import { toInputJson } from '@/lib/prisma-json'
import {
  createGuestClaimToken,
  normalizeGuestEmail,
} from '@/lib/academy/guest-checkout'

type FulfillStripeCourseParams = {
  orderId: string
  /** Null for Guest Checkout: the purchase exists before any User does. */
  userId?: string | null
  /** Stripe-collected email for Guest Checkout. */
  guestEmail?: string | null
  courseId: string
  amount: number
  currency: string
  stripeSessionId: string
  stripePaymentIntentId?: string | null
  stripeSubscriptionId?: string | null
  accessExpiresAt?: Date | null
  billingInterval?: 'one_time' | 'monthly'
}

export async function fulfillStripeCourseCheckout(params: FulfillStripeCourseParams) {
  const {
    orderId,
    courseId,
    amount,
    currency,
    stripeSessionId,
    stripePaymentIntentId,
    stripeSubscriptionId,
    accessExpiresAt,
    billingInterval,
  } = params
  const userId = params.userId ?? null
  const guestEmail = userId ? null : normalizeGuestEmail(params.guestEmail)

  return prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: { items: true, payments: true },
    })

    if (!order) {
      throw new Error(`Order ${orderId} not found`)
    }

    // A guest session may be replayed after the buyer has already claimed the
    // order (Stripe retries / confirm + webhook). Treat that as idempotent.
    if (
      order.userId &&
      userId &&
      order.userId !== userId
    ) {
      throw new Error('Order user mismatch')
    }
    if (order.userId && !userId && order.status !== 'paid') {
      throw new Error('Order user mismatch')
    }
    if (!order.userId && userId) {
      throw new Error('Order user mismatch')
    }

    const courseItem = order.items.find((item) => item.courseId === courseId && item.type === 'course')
    if (!courseItem) {
      throw new Error('Course order item not found')
    }

    if (order.status === 'paid') {
      const enrollmentUserId = order.userId ?? userId
      const existingEnrollment = enrollmentUserId
        ? await tx.enrollment.findUnique({
            where: { userId_courseId: { userId: enrollmentUserId, courseId } },
          })
        : null
      return {
        order,
        enrollment: existingEnrollment,
        alreadyFulfilled: true,
        guestClaimToken: null,
        guestClaimEmail: null,
      }
    }

    if (!userId && !guestEmail) {
      throw new Error('Guest checkout missing customer email')
    }

    const guestClaim = !userId ? createGuestClaimToken() : null

    const payment = await tx.payment.create({
      data: {
        orderId,
        userId,
        amount,
        currency: currency.toUpperCase(),
        destination: 'dao_treasury',
        destinationAddress: 'stripe',
        provider: 'stripe',
        status: 'confirmed',
        confirmedAt: new Date(),
        transactionHash: stripePaymentIntentId ?? stripeSessionId,
        metadata: toInputJson({
          stripeSessionId,
          stripePaymentIntentId,
          stripeSubscriptionId,
          billingInterval,
        }),
      },
    })

    await tx.order.update({
      where: { id: orderId },
      data: {
        status: 'paid',
        completedAt: new Date(),
        ...(guestClaim
          ? {
              guestEmail,
              guestClaimTokenHash: guestClaim.hash,
              guestClaimEmailSentAt: null,
              guestClaimedAt: null,
            }
          : {}),
        metadata: toInputJson({
          ...(typeof order.metadata === 'object' && order.metadata ? order.metadata : {}),
          stripeSessionId,
          stripePaymentIntentId,
          stripeSubscriptionId,
          billingInterval,
          ...(guestClaim
            ? { accessExpiresAt: accessExpiresAt?.toISOString() ?? null }
            : {}),
        }),
      },
    })

    if (guestClaim) {
      return {
        order: { ...order, userId: null, guestEmail },
        enrollment: null,
        payment,
        alreadyFulfilled: false,
        guestClaimToken: guestClaim.token,
        guestClaimEmail: guestEmail,
      }
    }

    const enrollment = await tx.enrollment.upsert({
      where: { userId_courseId: { userId: userId!, courseId } },
      update: {
        purchasedAt: new Date(),
        accessExpiresAt: billingInterval === 'monthly' ? accessExpiresAt ?? null : null,
        stripeSubscriptionId: stripeSubscriptionId ?? undefined,
        updatedAt: new Date(),
      },
      create: {
        id: crypto.randomUUID(),
        userId: userId!,
        courseId,
        progress: 0,
        completed: false,
        purchasedAt: new Date(),
        accessExpiresAt: billingInterval === 'monthly' ? accessExpiresAt ?? null : null,
        stripeSubscriptionId: stripeSubscriptionId ?? null,
        updatedAt: new Date(),
      },
    })

    await tx.orderItem.update({
      where: { id: courseItem.id },
      data: { enrollmentId: enrollment.id },
    })

    return {
      order,
      enrollment,
      payment,
      alreadyFulfilled: false,
      guestClaimToken: null,
      guestClaimEmail: null,
    }
  })
}
