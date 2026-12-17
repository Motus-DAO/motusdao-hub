import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { handleAuthError, getSessionFromRequest } from '@/lib/auth/session'
import { getStripeClient, isStripeConfigured } from '@/lib/stripe'
import { isCompletedZeroTotalCheckout } from '@/lib/academy/stripe-api-helpers'
import { maskGuestEmail, normalizeGuestEmail } from '@/lib/academy/guest-checkout'

const statusSchema = z.object({
  sessionId: z.string().min(1),
})

export async function GET(request: NextRequest) {
  try {
    if (!isStripeConfigured()) {
      return NextResponse.json({ error: 'Stripe no está configurado' }, { status: 503 })
    }

    const sessionId = statusSchema.parse({
      sessionId: request.nextUrl.searchParams.get('sessionId'),
    }).sessionId

    const auth = await getSessionFromRequest(request)
    const stripe = getStripeClient()
    const checkoutSession = await stripe.checkout.sessions.retrieve(sessionId)
    const metadataUserId = checkoutSession.metadata?.userId?.trim() || null
    const guestCheckout =
      !metadataUserId && checkoutSession.metadata?.guestCheckout === 'true'

    if (!metadataUserId && !guestCheckout) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 403 })
    }

    const courseId = checkoutSession.metadata?.courseId
    const orderId = checkoutSession.metadata?.orderId

    if (guestCheckout) {
      const order = orderId
        ? await prisma.order.findUnique({
            where: { id: orderId },
            select: {
              id: true,
              userId: true,
              status: true,
              guestEmail: true,
              metadata: true,
              items: {
                where: { type: 'course' },
                select: {
                  description: true,
                  course: { select: { slug: true, title: true } },
                },
              },
            },
          })
        : null

      const guestEmail = normalizeGuestEmail(order?.guestEmail)
      const orderStatus = order?.status ?? null
      const paid =
        checkoutSession.payment_status === 'paid' ||
        isCompletedZeroTotalCheckout(checkoutSession) ||
        orderStatus === 'paid' ||
        orderStatus === 'fulfilled'
      const metadata =
        order?.metadata &&
        typeof order.metadata === 'object' &&
        !Array.isArray(order.metadata)
          ? (order.metadata as Record<string, unknown>)
          : {}
      const courseItem = order?.items[0]

      return NextResponse.json({
        guest: true,
        sessionId,
        paymentStatus: checkoutSession.payment_status,
        orderStatus,
        paid,
        fulfilled: Boolean(order?.userId),
        claimed: Boolean(order?.userId),
        guestEmailMasked: guestEmail ? maskGuestEmail(guestEmail) : null,
        courseSlug:
          courseItem?.course?.slug ??
          (typeof metadata.courseSlug === 'string' ? metadata.courseSlug : null),
        courseTitle: courseItem?.course?.title ?? courseItem?.description ?? null,
      })
    }

    const userId = auth?.userId ?? null
    if (!userId) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    if (metadataUserId !== userId) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 403 })
    }

    let enrollment = null
    if (courseId) {
      enrollment = await prisma.enrollment.findUnique({
        where: { userId_courseId: { userId, courseId } },
        select: {
          id: true,
          userId: true,
          courseId: true,
          progress: true,
          completed: true,
        },
      })
    }

    let orderStatus: string | null = null
    if (orderId) {
      const order = await prisma.order.findUnique({
        where: { id: orderId },
        select: { status: true },
      })
      orderStatus = order?.status ?? null
    }

    const paid =
      checkoutSession.payment_status === 'paid' ||
      isCompletedZeroTotalCheckout(checkoutSession) ||
      orderStatus === 'paid' ||
      Boolean(enrollment)

    return NextResponse.json({
      sessionId,
      paymentStatus: checkoutSession.payment_status,
      orderStatus,
      paid,
      fulfilled: Boolean(enrollment),
      enrollment,
    })
  } catch (error) {
    const authResponse = handleAuthError(error)
    if (authResponse) return authResponse

    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'sessionId requerido' }, { status: 400 })
    }

    console.error('Error reading Stripe checkout status:', error)
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 })
  }
}
