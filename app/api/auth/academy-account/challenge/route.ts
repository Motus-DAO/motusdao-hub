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
  requestAccountLinkEmailCode,
  requestMinimalAccountEmailCode,
} from '@/lib/auth/account-setup'

const challengeSchema = z.object({
  mode: z.enum(['create', 'link']).optional(),
  email: z.string().email(),
})

export async function POST(request: NextRequest) {
  try {
    assertAllowedMutationOrigin(request.headers)
    const session = await requireSession(request)
    const body = challengeSchema.parse(await request.json())

    if (body.mode === 'link') {
      if (session.userId) {
        throw new AuthError(
          409,
          'Tu sesión ya tiene una cuenta.',
          'ACCOUNT_ALREADY_LINKED'
        )
      }
      await requestAccountLinkEmailCode({
        address: session.eoaAddress,
        email: body.email,
      })
      return NextResponse.json({ success: true, sent: true, mode: 'link' })
    }

    const result = await requestMinimalAccountEmailCode({
      address: session.eoaAddress,
      email: body.email,
    })

    if (result.status === 'existing') {
      const refreshed = await createSessionForUser({
        userId: result.userId,
        eoaAddress: session.eoaAddress,
        authProvider: session.authProvider,
      })
      const response = NextResponse.json({
        success: true,
        alreadyRegistered: true,
        userId: result.userId,
      })
      response.cookies.set(SESSION_COOKIE_NAME, refreshed.token, getSessionCookieOptions())
      return response
    }

    return NextResponse.json({ success: true, sent: true })
  } catch (error) {
    const authResponse = handleAuthError(error)
    if (authResponse) return authResponse

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Escribe un correo electrónico válido.' },
        { status: 400 }
      )
    }

    console.error('[auth/account-setup/challenge] Error:', error)
    return NextResponse.json(
      { error: 'No se pudo enviar el código de verificación.' },
      { status: 500 }
    )
  }
}
