import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { SESSION_COOKIE_NAME } from '@/lib/auth/constants'
import { getSessionCookieOptions, handleAuthError, requireSession, createSessionForUser } from '@/lib/auth/session'
import { assertAllowedMutationOrigin } from '@/lib/auth/allowed-origins'
import { createMinimalAcademyAccount } from '@/lib/auth/academy-account'

const accountSchema = z.object({
  email: z.string().email(),
  code: z.string().trim().min(4).max(12),
  consentToTerms: z.boolean(),
  consentToPrivacy: z.boolean(),
  authProvider: z.enum(['waap', 'privy', 'thirdweb', 'external']).optional(),
  authProviderId: z.string().max(200).optional(),
})

export async function POST(request: NextRequest) {
  try {
    assertAllowedMutationOrigin(request.headers)
    const session = await requireSession(request)
    const body = accountSchema.parse(await request.json())

    const result = await createMinimalAcademyAccount({
      address: session.eoaAddress,
      email: body.email,
      code: body.code,
      consentToTerms: body.consentToTerms,
      consentToPrivacy: body.consentToPrivacy,
      authProvider: body.authProvider ?? session.authProvider,
      authProviderId: body.authProviderId,
    })

    const refreshed = await createSessionForUser({
      userId: result.userId,
      eoaAddress: session.eoaAddress,
      authProvider: body.authProvider ?? session.authProvider,
    })

    const response = NextResponse.json({
      success: true,
      userId: result.userId,
      created: result.created,
      eoaAddress: session.eoaAddress,
      role: refreshed.role,
      isPlatformAdmin: refreshed.isPlatformAdmin,
      authProvider: refreshed.authProvider,
    })
    response.cookies.set(SESSION_COOKIE_NAME, refreshed.token, getSessionCookieOptions())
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

    console.error('[auth/academy-account] Error:', error)
    return NextResponse.json(
      { error: 'No se pudo crear la cuenta de Academia.' },
      { status: 500 }
    )
  }
}
