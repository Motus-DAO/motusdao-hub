import test from 'node:test'
import assert from 'node:assert/strict'
import {
  filterRosterMatches,
  getRosterPatientName,
  type RosterMatchStatus,
} from './roster-view'

const matches: Array<{
  id: string
  status: RosterMatchStatus
  user: { nombre?: string | null; apellido?: string | null; email?: string | null }
}> = [
  {
    id: 'active-1',
    status: 'active',
    user: { nombre: 'Ana', apellido: 'García', email: 'ana@example.com' },
  },
  {
    id: 'paused-1',
    status: 'paused',
    user: { nombre: 'Carlos', apellido: 'López', email: 'carlos@example.com' },
  },
  {
    id: 'ended-1',
    status: 'ended',
    user: { nombre: null, apellido: null, email: 'sin-nombre@example.com' },
  },
]

test('roster filters by the real Match statuses', () => {
  assert.deepEqual(
    filterRosterMatches(matches, '', 'active').map((match) => match.id),
    ['active-1']
  )
  assert.deepEqual(
    filterRosterMatches(matches, '', 'paused').map((match) => match.id),
    ['paused-1']
  )
  assert.deepEqual(
    filterRosterMatches(matches, '', 'ended').map((match) => match.id),
    ['ended-1']
  )
  assert.equal(filterRosterMatches(matches, '', 'all').length, 3)
})

test('roster search is case and accent insensitive', () => {
  assert.deepEqual(
    filterRosterMatches(matches, 'garcia', 'all').map((match) => match.id),
    ['active-1']
  )
  assert.deepEqual(
    filterRosterMatches(matches, 'CARLOS@EXAMPLE.COM', 'all').map((match) => match.id),
    ['paused-1']
  )
})

test('roster search handles unnamed patients and no results honestly', () => {
  assert.equal(getRosterPatientName(matches[2].user), 'Usuario sin nombre')
  assert.deepEqual(
    filterRosterMatches(matches, 'sin-nombre@example.com', 'all').map((match) => match.id),
    ['ended-1']
  )
  assert.deepEqual(filterRosterMatches(matches, 'persona inexistente', 'all'), [])
  assert.deepEqual(filterRosterMatches(matches, 'ana', 'ended'), [])
})
