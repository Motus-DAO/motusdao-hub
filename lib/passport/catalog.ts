import type { PrismaClient } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { courseCoverSrc } from '@/lib/academy/course-covers'

export const COURSE_COMPLETED_BADGE_KIND = 'course_completed'
export const PORTAL_CLINICO_REWARD_KEY = 'portal-clinico-invite'

export type PassportCourseSnapshot = {
  id: string
  title: string
  slug: string
  imageUrl: string | null
  isPublished: boolean
}

export function courseBadgeKey(courseId: string): string {
  return `course:${courseId}`
}

/**
 * New badge kinds can be added as new definitions + evaluators; the award
 * table and the userId relation stay unchanged.
 */
export function courseBadgeDefinition(course: PassportCourseSnapshot) {
  return {
    key: courseBadgeKey(course.id),
    title: course.title,
    description: 'Sello obtenido al completar este curso en Academia.',
    category: 'academic',
    kind: COURSE_COMPLETED_BADGE_KIND,
    criteria: { courseId: course.id, courseSlug: course.slug },
    imageUrl: courseCoverSrc(course),
    sortOrder: 0,
  }
}

/** Keeps one persistent badge definition per course, including legacy ones. */
export async function syncCoursePassportBadges(client: PrismaClient = prisma): Promise<number> {
  const courses = await client.course.findMany({
    select: { id: true, title: true, slug: true, imageUrl: true, isPublished: true },
    orderBy: { createdAt: 'asc' },
  })

  let synced = 0
  for (const [index, course] of courses.entries()) {
    const definition = courseBadgeDefinition(course)
    await client.passportBadge.upsert({
      where: { key: definition.key },
      create: { ...definition, isActive: course.isPublished, sortOrder: index },
      update: {
        title: definition.title,
        description: definition.description,
        category: definition.category,
        kind: definition.kind,
        criteria: definition.criteria,
        imageUrl: definition.imageUrl,
        sortOrder: index,
        isActive: course.isPublished,
      },
    })
    synced += 1
  }
  return synced
}

/**
 * The Portal Clínico invitation is deliberately prepared but inactive.
 * Commercial conditions are not defined yet and must not be invented here.
 */
export async function ensurePortalClinicoReward(client: PrismaClient = prisma): Promise<void> {
  await client.passportReward.upsert({
    where: { key: PORTAL_CLINICO_REWARD_KEY },
    create: {
      key: PORTAL_CLINICO_REWARD_KEY,
      title: 'Invitación al Portal Clínico',
      description: 'Recompensa futura de Motus Passport. Las condiciones se anunciarán más adelante.',
      kind: 'invitation',
      isActive: false,
    },
    update: {
      title: 'Invitación al Portal Clínico',
      description: 'Recompensa futura de Motus Passport. Las condiciones se anunciarán más adelante.',
      kind: 'invitation',
    },
  })
}

export async function syncPassportCatalog(
  client: PrismaClient = prisma
): Promise<{ badgesSynced: number }> {
  const badgesSynced = await syncCoursePassportBadges(client)
  await ensurePortalClinicoReward(client)
  return { badgesSynced }
}
