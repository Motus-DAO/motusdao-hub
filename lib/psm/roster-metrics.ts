import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'

export const DEFAULT_ROSTER_TIME_ZONE = 'America/Mexico_City'

export type RosterMetrics = {
  activeUsers: number
  sessionsToday: number
  pendingSessions: number
  reviewAverage: number | null
  reviewCount: number
  timeZone: string
}

export type RosterMetricsClient = {
  session: {
    count(args: { where: Prisma.SessionWhereInput }): Promise<number>
  }
  review: {
    aggregate(args: {
      where: Prisma.ReviewWhereInput
      _avg: { rating: true }
      _count: { rating: true }
    }): Promise<{
      _avg: { rating: number | null }
      _count: { rating: number }
    }>
  }
}

type ZonedDateTimeParts = {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
}

function getZonedParts(date: Date, timeZone: string): ZonedDateTimeParts {
  if (!Number.isFinite(date.getTime())) throw new RangeError('Invalid date')

  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date)

  const values: Partial<Record<Intl.DateTimeFormatPartTypes, number>> = {}
  for (const part of parts) {
    if (part.type !== 'literal') values[part.type] = Number(part.value)
  }

  return {
    year: values.year!,
    month: values.month!,
    day: values.day!,
    hour: values.hour!,
    minute: values.minute!,
    second: values.second!,
  }
}

export function resolveRosterTimeZone(timeZone?: string | null): string {
  const candidate = timeZone?.trim() || DEFAULT_ROSTER_TIME_ZONE
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: candidate }).format()
    return candidate
  } catch {
    return DEFAULT_ROSTER_TIME_ZONE
  }
}

function zonedMidnightToUtc(
  date: { year: number; month: number; day: number },
  timeZone: string
): Date {
  const target = Date.UTC(date.year, date.month - 1, date.day, 0, 0, 0)
  let guess = target

  // Resolve the UTC instant represented as 00:00 in the IANA zone. Repeating the
  // offset correction handles days where the offset changes at or near midnight.
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const represented = getZonedParts(new Date(guess), timeZone)
    const representedAsUtc = Date.UTC(
      represented.year,
      represented.month - 1,
      represented.day,
      represented.hour,
      represented.minute,
      represented.second
    )
    const difference = representedAsUtc - target
    if (difference === 0) return new Date(guess)
    guess -= difference
  }

  throw new RangeError(`Could not resolve local midnight for ${timeZone}`)
}

export function getZonedDayBounds(
  now: Date,
  timeZone: string
): { start: Date; end: Date } {
  const local = getZonedParts(now, timeZone)
  const localDate = { year: local.year, month: local.month, day: local.day }
  const nextDate = new Date(Date.UTC(local.year, local.month - 1, local.day + 1))

  return {
    start: zonedMidnightToUtc(localDate, timeZone),
    end: zonedMidnightToUtc(
      {
        year: nextDate.getUTCFullYear(),
        month: nextDate.getUTCMonth() + 1,
        day: nextDate.getUTCDate(),
      },
      timeZone
    ),
  }
}

export async function getPsmRosterMetrics(
  params: {
    psmId: string
    activeUsers: number
    timeZone?: string | null
    now?: Date
  },
  client: RosterMetricsClient = prisma as unknown as RosterMetricsClient
): Promise<RosterMetrics> {
  const timeZone = resolveRosterTimeZone(params.timeZone)
  const { start, end } = getZonedDayBounds(params.now ?? new Date(), timeZone)

  const [sessionsToday, pendingSessions, reviews] = await Promise.all([
    client.session.count({
      where: {
        psmId: params.psmId,
        status: { not: 'cancelled' },
        scheduledStart: { gte: start, lt: end },
      },
    }),
    client.session.count({
      where: { psmId: params.psmId, status: 'requested' },
    }),
    client.review.aggregate({
      where: { psmId: params.psmId, status: 'published' },
      _avg: { rating: true },
      _count: { rating: true },
    }),
  ])

  return {
    activeUsers: params.activeUsers,
    sessionsToday,
    pendingSessions,
    reviewAverage: reviews._avg.rating,
    reviewCount: reviews._count.rating,
    timeZone,
  }
}
