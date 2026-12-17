import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { assertAllowedMutationOrigin } from '@/lib/auth/allowed-origins'
import { handleAuthError } from '@/lib/auth/session'
import { getStripeClient, isStripeConfigured } from '@/lib/stripe'
import {
  canSendGuestClaimEmail,
  normalizeGuestEmail,
  rotateGuestClaimToken,
  sendGuestClaimEmail,
} from '@/lib/academy/guest-checkout'
import { SITE_URL } from '@/lib/constants'

const resendSchema = z.object({
  email: z.string().optional(),
  sessionId: z.string().min(1).optional(),
})

async function emailOrder(order: {
  id: string
  userId: string | null
  status: string
  guestEmail: string | null
  metadata: unknown
  items: Array<{ type: string; description: string; courseId: string | null }>
}): Promise<boolean> {
  if (!canSendGuestClaimEmail(order)) return false
  const email = normalizeGuestEmail(order.guestEmail)
  if (!email) return false

  const token = await rotateGuestClaimToken(order.id)
  const metadata =
    order.metadata && typeof order.metadata === 'object' && !Array.isArray(order.metadata)
      ? (order.metadata as Record<string, unknown>)
      : {}
  const origin =
    typeof metadata.returnOrigin === 'string' && metadata.returnOrigin.startsWith('http')
      ? metadata.returnOrigin
      : SITE_URL
  const courseTitle =
    order.items.find((item) => item.type === 'course')?.description ??
    'Tu curso de Academia'

  await sendGuestClaimEmail({
    to: email,
    courseTitle,
    token,
    origin,
  })
  await prisma.order
    .update({ where: { id: order.id }, data: { guestClaimEmailSentAt: new Date() } })
    .catch(() => undefined)
  return true
}

/**
 * Recover a guest purchase after leaving the success page or losing the email.
 * Always answers generically for email lookups to avoid leaking purchases.
 */
export async function POST(request: NextRequest) {
  try {
    assertAllowedMutationOrigin(request.headers)
    const body = resendSchema.parse(await request.json())

    if (body.sessionId) {
      if (!isStripeConfigured()) {
        return NextResponse.json({ error: 'Stripe no está configurado' }, { status: 503 })
      }
      const stripe = getStripeClient()
      const checkoutSession = await stripe.checkout.sessions.retrieve(body.sessionId)
      const orderId = checkoutSession.metadata?.orderId
      if (
        checkoutSession.metadata?.userId ||
        checkoutSession.metadata?.guestCheckout !== 'true' ||
        !orderId
      ) {
        return NextResponse.json({ success: true, sent: false })
      }
      const order = await prisma.order.findUnique({
        where: { id: orderId },
        include: { items: true },
      })
      if (!order) return NextResponse.json({ success: true, sent: false })
      const sent = await emailOrder(order)
      return NextResponse.json({ success: true, sent })
    }

    const email = normalizeGuestEmail(body.email)
    if (!email) {
      return NextResponse.json({ error: 'Escribe un correo válido.' }, { status: 400 })
    }

    const orders = await prisma.order.findMany({
      where: {
        guestEmail: { equals: email, mode: 'insensitive' },
        userId: null,
        status: 'paid',
      },
      include: { items: true },
      orderBy: { createdAt: 'desc' },
      take: 5,
    })

    let sent = 0
    for (const order of orders) {
      if (await emailOrder(order)) sent += 1
    }

    return NextResponse.json({ success: true, sent })
  } catch (error) {
    const authResponse = handleAuthError(error)
    if (authResponse) return authResponse

    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Solicitud inválida' }, { status: 400 })
    }

    console.error('[guest-checkout] resend failed:', error)
    return NextResponse.json(
      { error: 'No se pudo enviar el correo. Intenta de nuevo o escribe a soporte.' },
      { status: 503 }
    )
  }
}
