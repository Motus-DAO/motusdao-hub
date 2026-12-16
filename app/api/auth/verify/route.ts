import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { consumeAuthNonce } from '@/lib/auth/nonce'
import {
  createSessionToken,
  getSessionCookieOptions,
  type SessionPayload,
} from '@/lib/auth/session'
import { SESSION_COOKIE_NAME } from '@/lib/auth/constants'
import { handleAuthError, AuthError } from '@/lib/auth/errors'
import { verifySiweLogin } from '@/lib/auth/verify-siwe'
import { buildAuthIdentityUpdate } from '@/lib/auth/identity'
import { findUserForSignerAddress } from '@/lib/auth/linked-wallets'
import { assertAllowedMutationOrigin } from '@/lib/auth/allowed-origins'

const verifySchema = z.object({
  message: z.string().min(1),
  signature: z.string().min(1),
  authProvider: z.enum(['waap', 'privy', 'thirdweb', 'external']).optional(),
  authProviderId: z.string().optional(),
})

export async function POST(request: NextRequest) {
  try {
    assertAllowedMutationOrigin(request.headers)
    const body = verifySchema.parse(await request.json())
    const { address, nonce } = await verifySiweLogin({
      message: body.message,
      signature: body.signature,
    })

    const nonceValid = await consumeAuthNonce(address, nonce)
    if (!nonceValid) {
      throw new AuthError(401, 'Invalid or expired nonce')
    }

    const user = await findUserForSignerAddress(address)

    if (!user) {
      // Support trace for "wallet verified but no account" tickets. Only the
      // public signer address + provider are logged; never the SIWE message.
      console.warn('[auth/verify] signer has no Hub account', {
        address: address.toLowerCase(),
        authProvider: body.authProvider ?? null,
      })
    }

    if (
      user &&
      body.authProvider &&
      body.authProviderId &&
      (body.authProvider !== user.authProvider ||
        body.authProviderId !== user.authProviderId)
    ) {
      await prisma.user.update({
        where: { id: user.id },
        data: buildAuthIdentityUpdate({
          authProvider: body.authProvider,
          authProviderId: body.authProviderId,
        }),
      })
    }

    const sessionPayload: SessionPayload = {
      sub: user?.id ?? null,
      eoa: address.toLowerCase(),
      role: user?.role ?? null,
      isPlatformAdmin: user?.isPlatformAdmin === true,
      authProvider: body.authProvider ?? user?.authProvider ?? null,
    }

    const token = createSessionToken(sessionPayload)
    const response = NextResponse.json({
      success: true,
      userId: user?.id ?? null,
      eoaAddress: address,
      role: user?.role ?? null,
      isPlatformAdmin: user?.isPlatformAdmin === true,
      registered: Boolean(user),
    })

    response.cookies.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions())
    return response
  } catch (error) {
    const authResponse = handleAuthError(error)
    if (authResponse) return authResponse

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid request body', details: error.flatten() },
        { status: 400 }
      )
    }

    const message =
      error instanceof Error ? error.message : 'Authentication verification failed'
    console.error('[auth/verify] Error:', error)
    return NextResponse.json({ error: message }, { status: 401 })
  }
}
