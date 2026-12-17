import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { assertAllowedMutationOrigin } from '@/lib/auth/allowed-origins'
import { assertAuthenticatedUser } from '@/lib/auth/guards'
import { handleAuthError, requireSession } from '@/lib/auth/session'
import {
  ensureLegacyUserHasPrimaryLink,
  listLinkedWalletsForUser,
} from '@/lib/auth/linked-wallets'
import {
  ACADEMY_MINIMAL_PROFILE_DEFAULTS,
  academyAccountUpdateSchema,
  buildAcademyAccountPayload,
  getAcademyDisplayName,
  splitAcademyDisplayName,
} from '@/lib/academy/account'

const orderSelect = {
  id: true,
  status: true,
  currency: true,
  totalAmount: true,
  createdAt: true,
  items: {
    where: { type: 'course' as const },
    select: {
      description: true,
      quantity: true,
      totalAmount: true,
      currency: true,
    },
  },
  payments: {
    select: {
      provider: true,
      status: true,
    },
  },
} as const

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(request)
    const userId = assertAuthenticatedUser(session)

    const user = await prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: {
        email: true,
        profile: {
          select: {
            nombre: true,
            apellido: true,
            avatarUrl: true,
          },
        },
        orders: {
          where: {
            status: { in: ['paid', 'fulfilled'] },
            items: { some: { type: 'course' } },
          },
          orderBy: { createdAt: 'desc' },
          select: orderSelect,
        },
      },
    })

    if (!user) {
      return NextResponse.json({ error: 'Cuenta de Academia no encontrada' }, { status: 404 })
    }

    await ensureLegacyUserHasPrimaryLink(userId)
    const wallets = await listLinkedWalletsForUser(userId)

    return NextResponse.json(
      buildAcademyAccountPayload({
        email: user.email,
        profile: user.profile,
        orders: user.orders,
        wallets,
        sessionEoa: session.eoaAddress,
      })
    )
  } catch (error) {
    const authResponse = handleAuthError(error)
    if (authResponse) return authResponse

    console.error('[academy/account] Error reading account:', error)
    return NextResponse.json({ error: 'No se pudo cargar la cuenta' }, { status: 500 })
  }
}

export async function PATCH(request: NextRequest) {
  try {
    assertAllowedMutationOrigin(request.headers)
    const session = await requireSession(request)
    const userId = assertAuthenticatedUser(session)
    const body = academyAccountUpdateSchema.parse(await request.json())

    const user = await prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: {
        id: true,
        email: true,
        profile: {
          select: {
            nombre: true,
            apellido: true,
            avatarUrl: true,
          },
        },
      },
    })

    if (!user) {
      return NextResponse.json({ error: 'Cuenta de Academia no encontrada' }, { status: 404 })
    }

    const name = splitAcademyDisplayName(body.name, user.profile)

    const profile = await prisma.profile.upsert({
      where: { userId },
      update: {
        nombre: name.nombre,
        apellido: name.apellido,
      },
      create: {
        userId,
        nombre: name.nombre,
        apellido: name.apellido,
        ...ACADEMY_MINIMAL_PROFILE_DEFAULTS,
      },
      select: {
        nombre: true,
        apellido: true,
        avatarUrl: true,
      },
    })

    return NextResponse.json({
      account: {
        email: user.email,
        name: getAcademyDisplayName(profile),
        avatarUrl: profile.avatarUrl ?? null,
      },
    })
  } catch (error) {
    const authResponse = handleAuthError(error)
    if (authResponse) return authResponse

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Solicitud inválida', details: error.flatten() },
        { status: 400 }
      )
    }

    console.error('[academy/account] Error updating account:', error)
    return NextResponse.json({ error: 'No se pudo actualizar la cuenta' }, { status: 500 })
  }
}
