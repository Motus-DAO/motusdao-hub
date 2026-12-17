import test from 'node:test'
import assert from 'node:assert/strict'
import type { PassportAwardClient, PassportAwardCreate } from './award'
import { awardPassportForUser } from './award'

const courses = [
  {
    id: 'course-a',
    title: 'Escucha clínica',
    slug: 'escucha-clinica',
    imageUrl: '/cursos/escucha-clinica.webp',
    isPublished: true,
  },
  {
    id: 'course-b',
    title: 'Ética clínica',
    slug: 'etica-clinica',
    imageUrl: null,
    isPublished: true,
  },
]

function makeClient(completedCourseIds: string[] = [courses[0].id]) {
  const badges = new Map<string, { id: string; key: string }>()
  const awards = new Map<string, PassportAwardCreate>()
  let nextId = 1

  const client: PassportAwardClient = {
    async findCompletedEnrollments() {
      return completedCourseIds.map((courseId) => ({
        courseId,
        completedAt: new Date('2026-01-02T03:04:05.000Z'),
        course: courses.find((course) => course.id === courseId)!,
      }))
    },
    async upsertCourseBadge(course) {
      const key = `course:${course.id}`
      let badge = badges.get(key)
      if (!badge) {
        badge = { id: `badge-${nextId++}`, key }
        badges.set(key, badge)
      }
      return { id: badge.id }
    },
    async createAwards(rows) {
      let created = 0
      for (const row of rows) {
        const unique = `${row.userId}:${row.badgeId}`
        if (!awards.has(unique)) {
          awards.set(unique, row)
          created += 1
        }
      }
      return created
    },
  }

  return { client, badges, awards }
}

test('assignment: completed courses grant course badges and preserve historical dates', async () => {
  const { client, awards } = makeClient([courses[0].id, courses[1].id])

  const created = await awardPassportForUser('user-1', client)

  assert.equal(created, 2)
  assert.equal(awards.size, 2)
  const historical = [...awards.values()][0]
  assert.equal(historical.awardedAt.toISOString(), '2026-01-02T03:04:05.000Z')
})

test('assignment: a user without completions receives no badges', async () => {
  const { client, awards } = makeClient([])

  assert.equal(await awardPassportForUser('user-1', client), 0)
  assert.equal(awards.size, 0)
})

test('duplicates: re-running the evaluator does not create duplicate awards', async () => {
  const { client, awards } = makeClient([courses[0].id])

  assert.equal(await awardPassportForUser('user-1', client), 1)
  assert.equal(await awardPassportForUser('user-1', client), 0)
  assert.equal(await awardPassportForUser('user-2', client), 1)
  assert.equal(awards.size, 2)
})
