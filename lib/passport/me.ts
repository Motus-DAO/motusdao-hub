import type { PassportAward, PassportBadge, PassportReward, PassportRewardGrant } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { SITE_URL } from '@/lib/constants'
import { formatMotusName } from '@/lib/mns-utils'
import { isPublicCatalogCourse } from '@/lib/academy/public-catalog'
import { isHiddenLegacyAcademySlug } from '@/lib/academy/praxis-catalog'
import { COURSE_COMPLETED_BADGE_KIND } from './catalog'
import type { PassportBadgeView, PassportMePayload, PassportRewardView } from './types'

type AwardWithBadge = PassportAward & { badge: PassportBadge }

function courseIdFromBadge(badge: PassportBadge): string | null {
  if (badge.kind !== COURSE_COMPLETED_BADGE_KIND) return null
  const criteria = badge.criteria
  if (!criteria || typeof criteria !== 'object' || Array.isArray(criteria)) return null
  const courseId = (criteria as Record<string, unknown>).courseId
  return typeof courseId === 'string' ? courseId : null
}

function rewardStatus(
  reward: PassportReward,
  grant: PassportRewardGrant | undefined
): PassportRewardView['status'] {
  if (grant?.status === 'unlocked') return 'unlocked'
  if (!reward.isActive) return 'pending'
  return 'locked'
}

export async function getPassportMePayload(userId: string): Promise<PassportMePayload> {
  const [badges, awards, rewards, grants, enrollments, courses, user] = await Promise.all([
    prisma.passportBadge.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { title: 'asc' }],
    }),
    prisma.passportAward.findMany({
      where: { userId },
      include: { badge: true },
      orderBy: { awardedAt: 'desc' },
    }),
    prisma.passportReward.findMany({ orderBy: { createdAt: 'asc' } }),
    prisma.passportRewardGrant.findMany({ where: { userId } }),
    prisma.enrollment.findMany({
      where: { userId },
      select: { courseId: true, progress: true, completed: true },
    }),
    prisma.course.findMany({ select: { id: true, slug: true } }),
    prisma.user.findUnique({
      where: { id: userId },
      select: {
        motusName: true,
        role: true,
        registrationCompleted: true,
        onboardingStatus: true,
        psm: {
          select: { slug: true, verificationStatus: true, isAcceptingPatients: true },
        },
        passportPreference: { select: { publicBadges: true } },
      },
    }),
  ])

  const awardByBadgeId = new Map<string, AwardWithBadge>()
  for (const award of awards) awardByBadgeId.set(award.badgeId, award)

  const enrollmentByCourseId = new Map(enrollments.map((enrollment) => [enrollment.courseId, enrollment]))
  const publicCourseIds = new Set(
    courses.filter((course) => isPublicCatalogCourse(course)).map((course) => course.id)
  )
  const hiddenLegacyCourseIds = new Set(
    courses.filter((course) => isHiddenLegacyAcademySlug(course.slug)).map((course) => course.id)
  )
  const pendingCourseIds = new Set<string>(publicCourseIds)
  for (const enrollment of enrollments) {
    if (!hiddenLegacyCourseIds.has(enrollment.courseId)) pendingCourseIds.add(enrollment.courseId)
  }

  const visibleDefinitions = new Map<string, PassportBadge>()
  for (const badge of badges) {
    const earned = awardByBadgeId.has(badge.id)
    const courseId = courseIdFromBadge(badge)
    const visible = earned || courseId === null || pendingCourseIds.has(courseId)
    if (visible) visibleDefinitions.set(badge.id, badge)
  }
  for (const award of awards) {
    if (!visibleDefinitions.has(award.badge.id)) visibleDefinitions.set(award.badge.id, award.badge)
  }

  const visibleBadges: PassportBadgeView[] = Array.from(visibleDefinitions.values())
    .map((badge) => {
      const award = awardByBadgeId.get(badge.id)
      const courseId = courseIdFromBadge(badge)
      const enrollment = courseId ? enrollmentByCourseId.get(courseId) : undefined
      return {
        id: badge.id,
        key: badge.key,
        title: badge.title,
        description: badge.description,
        category: badge.category,
        imageUrl: badge.imageUrl,
        earned: Boolean(award),
        awardedAt: award ? award.awardedAt.toISOString() : null,
        progress: award ? 100 : courseId ? (enrollment?.progress ?? 0) : null,
      }
    })
    .sort((a, b) => {
      if (a.earned !== b.earned) return a.earned ? -1 : 1
      const aBadge = visibleDefinitions.get(a.id)!
      const bBadge = visibleDefinitions.get(b.id)!
      return aBadge.sortOrder - bBadge.sortOrder || a.title.localeCompare(b.title, 'es')
    })

  const grantByRewardId = new Map(grants.map((grant) => [grant.rewardId, grant]))
  const rewardViews: PassportRewardView[] = rewards.map((reward) => {
    const grant = grantByRewardId.get(reward.id)
    return {
      key: reward.key,
      title: reward.title,
      description: reward.description,
      kind: reward.kind,
      isActive: reward.isActive,
      status: rewardStatus(reward, grant),
      unlockedAt: grant?.unlockedAt ? grant.unlockedAt.toISOString() : null,
    }
  })

  const publicProfileSlug =
    user?.role === 'psm' &&
    user.registrationCompleted &&
    user.onboardingStatus === 'active' &&
    user.psm?.verificationStatus === 'approved' &&
    user.psm.isAcceptingPatients
      ? user.psm.slug
      : null

  return {
    motusName: formatMotusName(user?.motusName),
    publicBadges: Boolean(user?.passportPreference?.publicBadges),
    hasPublicProfile: Boolean(publicProfileSlug),
    publicProfileUrl: publicProfileSlug ? `${SITE_URL}/psicoterapia/${publicProfileSlug}` : null,
    summary: {
      earned: visibleBadges.filter((badge) => badge.earned).length,
      total: visibleBadges.length,
    },
    badges: visibleBadges,
    rewards: rewardViews,
  }
}
