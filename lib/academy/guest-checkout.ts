import { createHash, randomBytes } from 'crypto'
import type Stripe from 'stripe'
import { normalizeAccountEmail, isValidAccountEmail } from '@/lib/auth/account-setup'
import { normalizeBillingInterval } from '@/lib/academy/enrollment-access'
import { prisma } from '@/lib/prisma'
import { buildMotusEmailDocument, escapeHtml } from '@/lib/motus-email-layout'
import { sendResendEmail, supportMailFromAddress } from '@/lib/support-mail'

/** Public route that opens an email claim link. */
export const GUEST_CLAIM_PATH = '/academia/activar'

export function normalizeGuestEmail(value: string | null | undefined): string | null {
  if (!value) return null
  const normalized = normalizeAccountEmail(value)
  if (!isValidAccountEmail(normalized)) return null
  return normalized
}

export function maskGuestEmail(email: string): string {
  const normalized = normalizeAccountEmail(email)
  const at = normalized.lastIndexOf('@')
  if (at <= 0) return '***'
  const local = normalized.slice(0, at)
  const domain = normalized.slice(at + 1)
  const visible = local.slice(0, Math.min(1, local.length))
  return `${visible}***@${domain}`
}

export function hashGuestClaimToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex')
}

export function createGuestClaimToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString('base64url')
  return { token, hash: hashGuestClaimToken(token) }
}

export function extractStripeCheckoutEmail(
  session: Pick<Stripe.Checkout.Session, 'customer_details' | 'customer_email'>
): string | null {
  return normalizeGuestEmail(session.customer_details?.email ?? session.customer_email)
}

export function isGuestCheckoutMetadata(
  metadata: Stripe.Metadata | null | undefined
): boolean {
  return metadata?.guestCheckout === 'true' && !metadata.userId
}

export function buildGuestClaimUrl(origin: string, token: string): string {
  const base = origin.replace(/\/$/, '')
  return `${base}${GUEST_CLAIM_PATH}?token=${encodeURIComponent(token)}`
}

export function guestOrderClaimKey(order: {
  userId: string | null
  guestEmail: string | null
}): string | null {
  if (order.userId) return null
  return normalizeGuestEmail(order.guestEmail)
}

export function canSendGuestClaimEmail(order: {
  userId: string | null
  status: string
  guestEmail: string | null
}): boolean {
  return order.userId === null && order.status === 'paid' && Boolean(guestOrderClaimKey(order))
}

export async function sendGuestClaimEmail(params: {
  to: string
  courseTitle: string
  token: string
  origin: string
}): Promise<void> {
  const link = buildGuestClaimUrl(params.origin, params.token)
  const title = escapeHtml(params.courseTitle)
  const html = buildMotusEmailDocument({
    lang: 'es',
    eyebrow: 'Academia MotusDAO',
    title: 'Activa tu cuenta y reclama tu curso',
    bodyHtml: `
      <p style="margin:0 0 12px;">Ya recibimos tu pago de <strong>${title}</strong>.</p>
      <p style="margin:0 0 12px;">Activa tu cuenta para entrar al curso. No necesitas crear una cuenta ni conectar una wallet antes de pagar, y no te cobraremos de nuevo.</p>
      <p style="margin:0;">Este enlace es personal y puedes usarlo más tarde para recuperar tu compra si cierras esta página.</p>
    `,
    ctaHref: link,
    ctaLabel: 'Activar mi cuenta',
    prefooterHtml:
      'Si ya tienes una cuenta de MotusDAO, inicia sesión con tu método original al abrir el enlace. No fusionamos cuentas por coincidencia de correo.',
    footLinkHref: link,
    footLinkLabel: link,
    signoff: 'Academia MotusDAO',
  })
  const text = [
    `Ya recibimos tu pago de "${params.courseTitle}".`,
    'Activa tu cuenta para entrar al curso; no se te cobrará de nuevo.',
    `Enlace personal (también sirve para recuperar tu compra): ${link}`,
    'Si ya tienes una cuenta de MotusDAO, inicia sesión con tu método original. No fusionamos cuentas por coincidencia de correo.',
  ].join('\n\n')

  await sendResendEmail({
    from: supportMailFromAddress(),
    to: [params.to],
    subject: `Activa tu cuenta y reclama "${params.courseTitle}"`,
    html,
    text,
  })
}

export async function rotateGuestClaimToken(orderId: string): Promise<string> {
  const { token, hash } = createGuestClaimToken()
  await prisma.order.update({
    where: { id: orderId },
    data: {
      guestClaimTokenHash: hash,
      guestClaimEmailSentAt: null,
    },
  })
  return token
}

export async function findGuestOrderByClaimToken(token: string) {
  const hash = hashGuestClaimToken(token)
  return prisma.order.findUnique({
    where: { guestClaimTokenHash: hash },
    include: {
      items: {
        include: {
          course: {
            select: { id: true, title: true, slug: true },
          },
        },
      },
    },
  })
}

export type GuestClaimResult = {
  orderId: string
  userId: string
  enrollmentId: string
  alreadyClaimed: boolean
}

/**
 * Attach a paid guest order to an authenticated Hub user.
 * Existing accounts are never merged or rewritten: the caller must already
 * have a real session/account (or one created through the existing minimal
 * account flow). Claiming only links this purchase and its enrollment.
 */
export async function claimGuestCourseOrder(params: {
  orderId: string
  userId: string
}): Promise<GuestClaimResult> {
  const { orderId, userId } = params

  return prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: { items: true },
    })
    if (!order) throw new Error('Order not found')
    if (order.status !== 'paid' && order.status !== 'fulfilled') {
      throw new Error('Payment not confirmed')
    }
    if (order.userId && order.userId !== userId) {
      throw new Error('Order already claimed by another account')
    }

    const courseItem = order.items.find(
      (item) => item.type === 'course' && Boolean(item.courseId)
    )
    if (!courseItem?.courseId) throw new Error('Course order item not found')

    const courseId = courseItem.courseId
    const existing = await tx.enrollment.findUnique({
      where: { userId_courseId: { userId, courseId } },
    })
    if (order.userId === userId && existing) {
      if (courseItem.enrollmentId !== existing.id) {
        await tx.orderItem.update({
          where: { id: courseItem.id },
          data: { enrollmentId: existing.id },
        })
      }
      return {
        orderId: order.id,
        userId,
        enrollmentId: existing.id,
        alreadyClaimed: true,
      }
    }

    const metadata =
      order.metadata &&
      typeof order.metadata === 'object' &&
      !Array.isArray(order.metadata)
        ? (order.metadata as Record<string, unknown>)
        : {}
    const billingInterval = normalizeBillingInterval(
      typeof metadata.billingInterval === 'string' ? metadata.billingInterval : null
    )
    const accessExpiresAt =
      typeof metadata.accessExpiresAt === 'string'
        ? new Date(metadata.accessExpiresAt)
        : null
    const stripeSubscriptionId =
      typeof metadata.stripeSubscriptionId === 'string'
        ? metadata.stripeSubscriptionId
        : null
    const now = new Date()

    const enrollment = await tx.enrollment.upsert({
      where: { userId_courseId: { userId, courseId } },
      update: {
        purchasedAt: existing?.purchasedAt ?? now,
        accessExpiresAt:
          billingInterval === 'monthly'
            ? (accessExpiresAt ?? existing?.accessExpiresAt ?? null)
            : null,
        stripeSubscriptionId:
          stripeSubscriptionId ?? existing?.stripeSubscriptionId ?? undefined,
        updatedAt: now,
      },
      create: {
        id: crypto.randomUUID(),
        userId,
        courseId,
        progress: 0,
        completed: false,
        purchasedAt: now,
        accessExpiresAt: billingInterval === 'monthly' ? accessExpiresAt : null,
        stripeSubscriptionId: stripeSubscriptionId ?? null,
        updatedAt: now,
      },
    })

    await tx.order.update({
      where: { id: order.id },
      data: {
        userId,
        guestClaimedAt: order.guestClaimedAt ?? now,
        completedAt: order.completedAt ?? now,
      },
    })

    // The charge predates the user. Keep the user's finance history complete
    // once the purchase is claimed, without touching any other account data.
    await tx.payment.updateMany({
      where: { orderId: order.id, userId: null },
      data: { userId },
    })

    await tx.orderItem.update({
      where: { id: courseItem.id },
      data: { enrollmentId: enrollment.id },
    })

    return {
      orderId: order.id,
      userId,
      enrollmentId: enrollment.id,
      alreadyClaimed: false,
    }
  })
}
