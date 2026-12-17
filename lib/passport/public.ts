import type { PassportAward, PassportBadge } from '@prisma/client'
import type { PublicPassport } from './types'

export type PassportAwardWithBadge = PassportAward & { badge: PassportBadge }

/**
 * Public profiles may show only awards persisted by the backend, and only when
 * the owner explicitly enabled publicBadges.
 */
export function buildPublicPassport(input: {
  publicBadges: boolean
  awards: PassportAwardWithBadge[]
}): PublicPassport {
  if (!input.publicBadges) {
    return { public: false, badges: [] }
  }

  const badges = input.awards
    .map((award) => ({
      id: award.id,
      key: award.badge.key,
      title: award.badge.title,
      description: award.badge.description,
      category: award.badge.category,
      imageUrl: award.badge.imageUrl,
      awardedAt: award.awardedAt.toISOString(),
    }))
    .sort((a, b) => b.awardedAt.localeCompare(a.awardedAt) || a.title.localeCompare(b.title, 'es'))

  return { public: true, badges }
}
