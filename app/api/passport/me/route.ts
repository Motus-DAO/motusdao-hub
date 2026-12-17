import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { requireSession, handleAuthError } from '@/lib/auth/session'
import { assertAuthenticatedUser } from '@/lib/auth/guards'
import { awardPassportForUser } from '@/lib/passport/award'
import { getPassportMePayload } from '@/lib/passport/me'

const privacySchema = z.object({ publicBadges: z.boolean() }).strict()

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(request)
    const userId = assertAuthenticatedUser(session)

    try {
      await awardPassportForUser(userId)
    } catch (awardError) {
      // Awards are recoverable/idempotent; never block the passport view.
      console.error('[passport] award evaluation failed:', awardError)
    }

    return NextResponse.json(await getPassportMePayload(userId))
  } catch (error) {
    const authResponse = handleAuthError(error)
    if (authResponse) return authResponse
    console.error('Error fetching Motus Passport:', error)
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 })
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const session = await requireSession(request)
    const userId = assertAuthenticatedUser(session)
    const rawBody = await request.json().catch(() => null)
    const parsed = privacySchema.safeParse(rawBody)
    if (!parsed.success) {
      return NextResponse.json({ error: 'Preferencia inválida' }, { status: 400 })
    }

    const preference = await prisma.passportPreference.upsert({
      where: { userId },
      create: { userId, publicBadges: parsed.data.publicBadges },
      update: { publicBadges: parsed.data.publicBadges },
      select: { publicBadges: true },
    })

    return NextResponse.json({ success: true, publicBadges: preference.publicBadges })
  } catch (error) {
    const authResponse = handleAuthError(error)
    if (authResponse) return authResponse
    console.error('Error updating Motus Passport privacy:', error)
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 })
  }
}
