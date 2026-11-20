export type RosterMatchStatus = 'active' | 'paused' | 'ended'
export type RosterStatusFilter = 'all' | RosterMatchStatus

export type RosterPatient = {
  id: string
  email?: string | null
  nombre?: string | null
  apellido?: string | null
  telefono?: string | null
  ciudad?: string | null
  pais?: string | null
  avatarUrl?: string | null
  problematica?: string | null
  tipoAtencion?: string | null
}

export type RosterActiveMatch = {
  id: string
  userId: string
  status: RosterMatchStatus
  matchedAt: string
  officeUrl?: string | null
  user: RosterPatient
}

export type RosterHistoryMatch = {
  id: string
  userId: string
  status: RosterMatchStatus
  matchedAt: string
  endedAt?: string | null
  reason?: string | null
  user: RosterPatient
}

export type PsmRosterResponse = {
  activeMatches: RosterActiveMatch[]
  matchHistory: RosterHistoryMatch[]
  capacity: {
    current: number
    max: number
    available: number
  }
  metrics: {
    activeUsers: number
    sessionsToday: number
    pendingSessions: number
    reviewAverage: number | null
    reviewCount: number
    timeZone: string
  }
}

type FilterableRosterMatch = {
  status: string
  user: {
    nombre?: string | null
    apellido?: string | null
    email?: string | null
  }
}

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLocaleLowerCase('es')
}

export function getRosterPatientName(
  patient: Pick<RosterPatient, 'nombre' | 'apellido'>
): string {
  const name = `${patient.nombre ?? ''} ${patient.apellido ?? ''}`.trim()
  return name || 'Usuario sin nombre'
}

export function filterRosterMatches<T extends FilterableRosterMatch>(
  matches: T[],
  searchTerm: string,
  status: RosterStatusFilter
): T[] {
  const query = normalizeSearchText(searchTerm)

  return matches.filter((match) => {
    if (status !== 'all' && match.status !== status) return false
    if (!query) return true

    const haystack = normalizeSearchText(
      `${getRosterPatientName(match.user)} ${match.user.email ?? ''}`
    )
    return haystack.includes(query)
  })
}
