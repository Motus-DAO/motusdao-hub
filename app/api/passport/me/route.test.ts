import test from 'node:test'
import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'
import { GET, PATCH } from './route'

test('permissions: private Passport requires an authenticated session', async () => {
  const response = await GET(new NextRequest('http://localhost/api/passport/me'))
  assert.equal(response.status, 401)
})

test('permissions: privacy updates require an authenticated session', async () => {
  const request = new NextRequest('http://localhost/api/passport/me', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ publicBadges: true }),
  })
  const response = await PATCH(request)
  assert.equal(response.status, 401)
})
