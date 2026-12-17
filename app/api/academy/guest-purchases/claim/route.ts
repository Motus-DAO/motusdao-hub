import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { SESSION_COOKIE_NAME } from '@/lib/auth/constants'
import {
  createSessionForUser,
  getSessionCookieOptions,
  handleAuthError,
  requireSession,
} from '@/lib/auth/session'
import { assertAllowedMutationOrigin } from '@/lib/auth/allowed-origins'
import { AuthError } from '@/lib/auth/errors'
import {
  findActiveAccountByEmail,
  createMinimalAccount,
} from '@/lib/auth/account-setup'
import {
  claimGuestCourseOrder,
  findGuestOrderByClaimToken,
  maskGuestEmail,
  normalizeGuestEmail,
} from '@/lib/academy/guest-checkout'

const claimSchema = z.object({
  token: z.string().min(16).max(500),
  consentToTerms: z.boolean().optional(),
  consentToPrivacy: z.boolean().optional(),
})

function orderCourse(order: Awaited<ReturnType<typeof findGuestOrderByClaimToken>>) {
  const item = order?.items.find((entry) => entry.type === 'course' && entry.course)
  return item?.course
    ? { title: item.course.title, slug: item.course.slug }
    : null
}

/**
 * Public preview for the emailed claim link. Only masked buyer data and course
 * identity are returned; the token itself is the capability.
 */
export async function GET(request: NextRequest) {
  try {
    const token = request.nextUrl.searchParams.get('token')?.trim()
    if (!token) {
      return NextResponse.json({ error: 'Token requerido' }, { status: 400 })
    }

    const order = await findGuestOrderByClaimToken(token)
    if (!order || (order.status !== 'paid' && order.status !== 'fulfilled')) {
      return NextResponse.json({ error: 'Enlace inválido o vencido' }, { status: 404 })
    }

    const email = normalizeGuestEmail(order.guestEmail)
    const existing = order.userId
      ? null
      : email
        ? await findActiveAccountByEmail(email)
        : null

    return NextResponse.json({
      valid: true,
      claimed: Boolean(order.userId),
      course: orderCourse(order),
      emailMasked: email ? maskGuestEmail(email) : null,
      existingAccount: Boolean(existing),
    })
  } catch (error) {
    console.error('[guest-checkout] claim preview failed:', error)
    return NextResponse.json({ error: 'No se pudo revisar la compra' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    assertAllowedMutationOrigin(request.headers)
    const session = await requireSession(request)
    const body = claimSchema.parse(await request.json())

    const order = await findGuestOrderByClaimToken(body.token)
    if (!order || (order.status !== 'paid' && order.status !== 'fulfilled')) {
      throw new AuthError(404, 'Enlace inválido o vencido.', 'GUEST_CLAIM_INVALID')
    }

    if (order.userId) {
      if (!session.userId || session.userId !== order.userId) {
        throw new AuthError(
          409,
          'Esta compra ya fue reclamada. Inicia sesión con la cuenta que la activó.',
          'GUEST_CLAIM_ALREADY_CLAIMED'
        )
      }
    }

    let userId = session.userId
    let created = false
    let sessionToken: string | null = null

    if (!userId) {
      const email = normalizeGuestEmail(order.guestEmail)
      if (!email) {
        throw new AuthError(
          409,
          'La compra no tiene un correo válido. Escribe a soporte para activarla.',
          'GUEST_CLAIM_EMAIL_MISSING'
        )
      }

      // The claim link was sent to the Stripe email, so opening it already
      // proves that mailbox. Reuse the canonical minimal-account flow without
      // an extra OTP round. Deciding conflicts by email stays with that flow:
      // an existing account is never auto-merged or given this wallet silently.
      const result = await createMinimalAccount({
        address: session.eoaAddress,
        email,
        providerVerifiedEmail: email,
        consentToTerms: body.consentToTerms === true,
        consentToPrivacy: body.consentToPrivacy === true,
        authProvider: session.authProvider,
      })
      userId = result.userId
      created = result.created

      const refreshed = await createSessionForUser({
        userId,
        eoaAddress: session.eoaAddress,
        authProvider: session.authProvider,
      })
      sessionToken = refreshed.token
    }

    const claimed = await claimGuestCourseOrder({ orderId: order.id, userId })

    const response = NextResponse.json({
      success: true,
      userId,
      created,
      alreadyClaimed: claimed.alreadyClaimed,
      enrollmentId: claimed.enrollmentId,
      course: orderCourse(order),
    })
    if (sessionToken) {
      response.cookies.set(
        SESSION_COOKIE_NAME,
        sessionToken,
        getSessionCookieOptions()
      )
    }
    return response
  } catch (error) {
    const authResponse = handleAuthError(error)
    if (authResponse) return authResponse

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Solicitud inválida', details: error.flatten() },
        { status: 400 }
      )
    }

    const message =
      error instanceof Error ? error.message : 'No se pudo activar tu compra.'
    console.error('[guest-checkout] claim failed:', error)
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
