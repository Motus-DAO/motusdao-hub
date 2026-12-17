import test from 'node:test'
import assert from 'node:assert/strict'
import { buildPublicPassport, type PassportAwardWithBadge } from './public'

function award(id: string, title: string, awardedAt: string): PassportAwardWithBadge {
  return {
    id,
    userId: 'user-1',
    badgeId: `badge-${id}`,
    sourceKey: 'course-1',
    metadata: null,
    awardedAt: new Date(awardedAt),
    createdAt: new Date(awardedAt),
    badge: {
      id: `badge-${id}`,
      key: `course:${id}`,
      title,
      description: null,
      category: 'academic',
      kind: 'course_completed',
      criteria: null,
      imageUrl: null,
      isActive: true,
      sortOrder: 0,
      createdAt: new Date(awardedAt),
      updatedAt: new Date(awardedAt),
    },
  }
}

test('privacy: private preferences never expose badges publicly', () => {
  const result = buildPublicPassport({
    publicBadges: false,
    awards: [award('1', 'Escucha clínica', '2026-01-01T00:00:00.000Z')],
  })

  assert.deepEqual(result, { public: false, badges: [] })
})

test('privacy: only persisted awards are exposed when the owner opts in', () => {
  const result = buildPublicPassport({
    publicBadges: true,
    awards: [
      award('older', 'Ética clínica', '2025-01-01T00:00:00.000Z'),
      award('newer', 'Escucha clínica', '2026-01-01T00:00:00.000Z'),
    ],
  })

  assert.equal(result.public, true)
  assert.deepEqual(
    result.badges.map((badge) => badge.title),
    ['Escucha clínica', 'Ética clínica']
  )
  assert.equal(result.badges[0].awardedAt, '2026-01-01T00:00:00.000Z')
})
