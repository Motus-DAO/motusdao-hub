import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { assertAllowedMutationOrigin } from '@/lib/auth/allowed-origins'
import { assertAuthenticatedUser } from '@/lib/auth/guards'
import { handleAuthError, requireSession } from '@/lib/auth/session'
import {
  ACADEMY_MINIMAL_PROFILE_DEFAULTS,
  getAcademyDisplayName,
  isValidAcademyAvatarStoragePath,
} from '@/lib/academy/account'
import { uploadAvatar } from '@/lib/storage'
import { resolveUploadActor } from '@/lib/storage-auth'

export async function POST(request: NextRequest) {
  try {
    assertAllowedMutationOrigin(request.headers)
    const session = await requireSession(request)
    const userId = assertAuthenticatedUser(session)

    const user = await prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { email: true },
    })
    if (!user) {
      return NextResponse.json({ error: 'Cuenta de Academia no encontrada' }, { status: 404 })
    }

    const formData = await request.formData()
    const file = formData.get('file')
    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json({ error: 'No se recibió una foto de perfil válida.' }, { status: 400 })
    }

    const actor = await resolveUploadActor(request, null, userId)
    const { storagePath, publicUrl } = await uploadAvatar({
      file,
      ownerKey: actor.ownerKey,
    })

    if (!isValidAcademyAvatarStoragePath(storagePath, actor.ownerKey)) {
      throw new Error('Invalid avatar storage path')
    }

    const profile = await prisma.profile.upsert({
      where: { userId },
      update: {
        avatarUrl: publicUrl,
        avatarStoragePath: storagePath,
      },
      create: {
        userId,
        nombre: '',
        apellido: '',
        ...ACADEMY_MINIMAL_PROFILE_DEFAULTS,
        avatarUrl: publicUrl,
        avatarStoragePath: storagePath,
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

    console.error('[academy/account/avatar] Error:', error)
    const message = error instanceof Error ? error.message : 'Unknown error'
    const status =
      message.includes('Not authorized') || message.includes('does not match')
        ? 403
        : message.includes('Invalid') || message.includes('too large') || message.includes('Unsupported')
          ? 400
          : 500

    return NextResponse.json({ error: message }, { status })
  }
}
