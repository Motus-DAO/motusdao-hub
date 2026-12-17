import type { PrismaClient } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import {
  courseBadgeDefinition,
  type PassportCourseSnapshot,
} from './catalog'

export type PassportAwardCreate = {
  userId: string
  badgeId: string
  sourceKey: string
  metadata: {
    courseSlug: string
  }
  awardedAt: Date
}

export type PassportAwardClient = {
  findCompletedEnrollments: (userId: string) => Promise<
    Array<{
      courseId: string
      completedAt: Date
      course: PassportCourseSnapshot
    }>
  >
  upsertCourseBadge: (course: PassportCourseSnapshot) => Promise<{ id: string }>
  createAwards: (awards: PassportAwardCreate[]) => Promise<number>
}

export function createPrismaPassportAwardClient(
  client: PrismaClient = prisma
): PassportAwardClient {
  return {
    async findCompletedEnrollments(userId) {
      const rows = await client.enrollment.findMany({
        where: { userId, completed: true },
        select: {
          courseId: true,
          updatedAt: true,
          course: {
            select: { id: true, title: true, slug: true, imageUrl: true, isPublished: true },
          },
        },
        orderBy: { updatedAt: 'asc' },
      })
      return rows.map((row) => ({
        courseId: row.courseId,
        completedAt: row.updatedAt,
        course: row.course,
      }))
    },

    async upsertCourseBadge(course) {
      const definition = courseBadgeDefinition(course)
      const badge = await client.passportBadge.upsert({
        where: { key: definition.key },
        create: { ...definition, isActive: course.isPublished },
        update: {
          title: definition.title,
          description: definition.description,
          category: definition.category,
          kind: definition.kind,
          criteria: definition.criteria,
          imageUrl: definition.imageUrl,
          isActive: course.isPublished,
        },
        select: { id: true },
      })
      return { id: badge.id }
    },

    async createAwards(awards) {
      if (awards.length === 0) return 0
      const result = await client.passportAward.createMany({
        data: awards,
        skipDuplicates: true,
      })
      return result.count
    },
  }
}

/**
 * Grants every currently eligible course-completion badge. The DB unique
 * key (userId, badgeId) plus skipDuplicates make this safe to call repeatedly.
 */
export async function awardPassportForUser(
  userId: string,
  client: PassportAwardClient = createPrismaPassportAwardClient()
): Promise<number> {
  const completions = await client.findCompletedEnrollments(userId)
  if (completions.length === 0) return 0

  const awards: PassportAwardCreate[] = []
  for (const completion of completions) {
    const badge = await client.upsertCourseBadge(completion.course)
    awards.push({
      userId,
      badgeId: badge.id,
      sourceKey: completion.courseId,
      metadata: { courseSlug: completion.course.slug },
      awardedAt: completion.completedAt,
    })
  }

  return client.createAwards(awards)
}

/** Recognizes historical completions for existing users. */
export async function backfillPassportAwards(
  client: PrismaClient = prisma
): Promise<number> {
  const users = await client.enrollment.findMany({
    where: { completed: true },
    select: { userId: true },
    distinct: ['userId'],
  })
  const awardClient = createPrismaPassportAwardClient(client)

  let created = 0
  for (const user of users) {
    created += await awardPassportForUser(user.userId, awardClient)
  }
  return created
}
