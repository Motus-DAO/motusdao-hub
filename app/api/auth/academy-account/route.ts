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
  createMinimalAccount,
  findActiveAccountByEmail,
  linkWalletToExistingAccount,
} from '@/lib/auth/account-setup'
import { resolveVerifiedProviderEmail } from '@/lib/auth/provider-identity'

const accountSchema = z.object({
  mode: z.enum(['create', 'link']).optional(),
  email: z.string().email(),
  code: z.string().trim().min(4).max(12).optional(),
  consentToTerms: z.boolean().optional(),
  consentToPrivacy: z.boolean().optional(),
  authProvider: z.enum(['waap', 'privy', 'thirdweb', 'external']).optional(),
  authProviderId: z.string().max(200).optional(),
})

/**
 * Provider email evidence for the current unlinked SIWE session.
 * Thirdweb is the only provider with a server-verifiable email endpoint today;
 * WaaP/Human Tech continues with the OTP form.
 */
export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(request)
    if (session.userId) {
      return NextResponse.json({
        accountLinked: true,
        provider: session.authProvider,
        providerEmail: null,
        providerEmailVerified: false,
        existingAccount: false,
      })
    }

    const evidence = await resolveVerifiedProviderEmail({
      authProvider: session.authProvider,
      eoaAddress: session.eoaAddress,
    })
    const providerEmail = evidence?.email ?? null
    const existing = providerEmail
      ? await findActiveAccountByEmail(providerEmail)
      : null

    return NextResponse.json({
      accountLinked: false,
      provider: session.authProvider,
      providerEmail,
      providerEmailVerified: Boolean(evidence),
      existingAccount: Boolean(existing && existing.userId !== session.userId),
    })
  } catch (error) {
    const authResponse = handleAuthError(error)
    if (authResponse) return authResponse

    console.error('[auth/account-setup] Error resolving provider email:', error)
    return NextResponse.json(
      { error: 'No se pudo comprobar el correo del proveedor.' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  try {
    assertAllowedMutationOrigin(request.headers)
    const session = await requireSession(request)
    const body = accountSchema.parse(await request.json())

    if (body.mode === 'link') {
      if (session.userId) {
        throw new AuthError(
          409,
          'Tu sesión ya tiene una cuenta.',
          'ACCOUNT_ALREADY_LINKED'
        )
      }
      const evidence = body.code?.trim()
        ? null
        : await resolveVerifiedProviderEmail({
            authProvider: session.authProvider,
            eoaAddress: session.eoaAddress,
          })

      const linked = await linkWalletToExistingAccount({
        address: session.eoaAddress,
        email: body.email,
        code: body.code,
        providerVerifiedEmail: evidence?.email ?? null,
      })
      const refreshed = await createSessionForUser({
        userId: linked.userId,
        eoaAddress: session.eoaAddress,
        authProvider: session.authProvider,
      })
      const response = NextResponse.json({
        success: true,
        userId: linked.userId,
        created: false,
        linked: true,
        eoaAddress: session.eoaAddress,
        role: refreshed.role,
        isPlatformAdmin: refreshed.isPlatformAdmin,
        authProvider: refreshed.authProvider,
      })
      response.cookies.set(SESSION_COOKIE_NAME, refreshed.token, getSessionCookieOptions())
      return response
    }

    let providerVerifiedEmail: string | null = null
    if (!body.code) {
      const evidence = await resolveVerifiedProviderEmail({
        authProvider: session.authProvider,
        eoaAddress: session.eoaAddress,
      })
      providerVerifiedEmail = evidence?.email ?? null
    }

    const result = await createMinimalAccount({
      address: session.eoaAddress,
      email: body.email,
      code: body.code,
      providerVerifiedEmail,
      consentToTerms: body.consentToTerms === true,
      consentToPrivacy: body.consentToPrivacy === true,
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

    console.error('[auth/account-setup] Error:', error)
    return NextResponse.json(
      { error: 'No se pudo crear la cuenta.' },
      { status: 500 }
    )
  }
}
