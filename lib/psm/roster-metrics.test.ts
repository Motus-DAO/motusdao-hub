import test from 'node:test'
import assert from 'node:assert/strict'
import type { Prisma } from '@prisma/client'
import {
  DEFAULT_ROSTER_TIME_ZONE,
  getPsmRosterMetrics,
  getZonedDayBounds,
  resolveRosterTimeZone,
  type RosterMetricsClient,
} from './roster-metrics'

function iso(date: Date): string {
  return date.toISOString()
}

test('roster day bounds use midnight in the PSM timezone', () => {
  const { start, end } = getZonedDayBounds(
    new Date('2026-11-20T15:00:00.000Z'),
    'America/Mexico_City'
  )

  assert.equal(iso(start), '2026-11-20T06:00:00.000Z')
  assert.equal(iso(end), '2026-11-21T06:00:00.000Z')
})

test('roster day bounds respect spring DST instead of assuming 24 hours', () => {
  const { start, end } = getZonedDayBounds(
    new Date('2026-03-08T15:00:00.000Z'),
    'America/New_York'
  )

  assert.equal(iso(start), '2026-03-08T05:00:00.000Z')
  assert.equal(iso(end), '2026-03-09T04:00:00.000Z')
  assert.equal((end.getTime() - start.getTime()) / 3_600_000, 23)
})

test('roster day bounds respect autumn DST', () => {
  const { start, end } = getZonedDayBounds(
    new Date('2026-11-01T15:00:00.000Z'),
    'America/New_York'
  )

  assert.equal(iso(start), '2026-11-01T04:00:00.000Z')
  assert.equal(iso(end), '2026-11-02T05:00:00.000Z')
  assert.equal((end.getTime() - start.getTime()) / 3_600_000, 25)
})

test('roster metrics aggregate real sessions and published reviews', async () => {
  const sessionWhere: Prisma.SessionWhereInput[] = []
  let reviewWhere: Prisma.ReviewWhereInput | null = null
  let sessionCall = 0

  const client: RosterMetricsClient = {
    session: {
      count: async (args) => {
        sessionWhere.push(args.where)
        sessionCall += 1
        return sessionCall === 1 ? 4 : 2
      },
    },
    review: {
      aggregate: async (args) => {
        reviewWhere = args.where
        return { _avg: { rating: 4.5 }, _count: { rating: 2 } }
      },
    },
  }

  const metrics = await getPsmRosterMetrics(
    {
      psmId: 'psm-1',
      activeUsers: 3,
      timeZone: 'America/Mexico_City',
      now: new Date('2026-11-20T15:00:00.000Z'),
    },
    client
  )

  assert.deepEqual(metrics, {
    activeUsers: 3,
    sessionsToday: 4,
    pendingSessions: 2,
    reviewAverage: 4.5,
    reviewCount: 2,
    timeZone: 'America/Mexico_City',
  })
  assert.deepEqual(sessionWhere[0], {
    psmId: 'psm-1',
    status: { not: 'cancelled' },
    scheduledStart: {
      gte: new Date('2026-11-20T06:00:00.000Z'),
      lt: new Date('2026-11-21T06:00:00.000Z'),
    },
  })
  assert.deepEqual(sessionWhere[1], { psmId: 'psm-1', status: 'requested' })
  assert.deepEqual(reviewWhere, { psmId: 'psm-1', status: 'published' })
})

test('roster metrics return zero sessions and no invented rating', async () => {
  const client: RosterMetricsClient = {
    session: { count: async () => 0 },
    review: {
      aggregate: async () => ({ _avg: { rating: null }, _count: { rating: 0 } }),
    },
  }

  const metrics = await getPsmRosterMetrics(
    { psmId: 'psm-empty', activeUsers: 0, now: new Date('2026-11-20T15:00:00.000Z') },
    client
  )

  assert.equal(metrics.activeUsers, 0)
  assert.equal(metrics.sessionsToday, 0)
  assert.equal(metrics.pendingSessions, 0)
  assert.equal(metrics.reviewAverage, null)
  assert.equal(metrics.reviewCount, 0)
})

test('invalid IANA timezone falls back and never crashes the roster', async () => {
  assert.equal(resolveRosterTimeZone('Mars/Olympus_Mons'), DEFAULT_ROSTER_TIME_ZONE)
  assert.throws(
    () => getZonedDayBounds(new Date('2026-11-20T15:00:00.000Z'), 'Mars/Olympus_Mons'),
    RangeError
  )

  const client: RosterMetricsClient = {
    session: { count: async () => 0 },
    review: {
      aggregate: async () => ({ _avg: { rating: null }, _count: { rating: 0 } }),
    },
  }
  const metrics = await getPsmRosterMetrics(
    { psmId: 'psm-1', activeUsers: 0, timeZone: 'Mars/Olympus_Mons' },
    client
  )
  assert.equal(metrics.timeZone, DEFAULT_ROSTER_TIME_ZONE)
})
