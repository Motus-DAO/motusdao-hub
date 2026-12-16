import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  assertAllowedMutationOrigin,
  getAllowedHosts,
  isAllowedOrigin,
  originFromRequestHeaders,
  resolveAllowedOrigin,
  resolveBrowserRequestOrigin,
} from './allowed-origins'
import { assertAllowedSiweUri } from './siwe-domain'
import { AuthError } from './errors'

function headers(values: Record<string, string>) {
  const lower = new Map(
    Object.entries(values).map(([key, value]) => [key.toLowerCase(), value])
  )
  return { get: (name: string) => lower.get(name.toLowerCase()) ?? null }
}

describe('Academia/Hub origin allowlist', () => {
  it('includes both canonical Motus hosts and rejects unknown ones', () => {
    const hosts = getAllowedHosts()
    assert.ok(hosts.has('app.motusdao.org'))
    assert.ok(hosts.has('academia.motusdao.org'))
    assert.equal(isAllowedOrigin('https://academia.motusdao.org/academia'), true)
    assert.equal(isAllowedOrigin('https://app.motusdao.org/academia'), true)
    assert.equal(isAllowedOrigin('https://evil.example/academia'), false)
    assert.equal(isAllowedOrigin('javascript:alert(1)'), false)
  })

  it('does not trust an arbitrary forwarded host', () => {
    const evil = originFromRequestHeaders(
      headers({ host: 'evil.example', 'x-forwarded-proto': 'https' })
    )
    assert.equal(evil, 'https://evil.example')
    const resolved = resolveAllowedOrigin(evil)
    assert.equal(new URL(resolved).hostname === 'evil.example', false)

    const allowed = originFromRequestHeaders(
      headers({
        'x-forwarded-host': 'academia.motusdao.org',
        'x-forwarded-proto': 'https',
      })
    )
    assert.equal(allowed, 'https://academia.motusdao.org')
    assert.equal(resolveAllowedOrigin(allowed), 'https://academia.motusdao.org')
  })

  it('rejects mutation requests from an unknown Origin/Referer', () => {
    assert.throws(
      () =>
        assertAllowedMutationOrigin(
          headers({ origin: 'https://evil.example', host: 'app.motusdao.org' })
        ),
      (error: unknown) => error instanceof AuthError && error.statusCode === 403
    )

    assert.doesNotThrow(() =>
      assertAllowedMutationOrigin(
        headers({ origin: 'https://academia.motusdao.org' })
      )
    )
    assert.doesNotThrow(() => assertAllowedMutationOrigin(headers({})))
  })

  it('allows the local Hub and landing dev ports outside production', () => {
    if (process.env.NODE_ENV === 'production') return
    assert.equal(isAllowedOrigin('http://localhost:3000/academia'), true)
    assert.equal(isAllowedOrigin('http://localhost:3001/academia'), true)
    assert.equal(isAllowedOrigin('http://127.0.0.1:3000/academia'), true)
    assert.equal(isAllowedOrigin('http://127.0.0.1:3001/academia'), true)
  })

  it('prefers the allowed browser origin for SIWE issuance over the forwarded Host', () => {
    assert.equal(
      resolveBrowserRequestOrigin(
        headers({
          referer: 'https://academia.motusdao.org/academia/mi-cuenta',
          'x-forwarded-host': 'app.motusdao.org',
          'x-forwarded-proto': 'https',
        })
      ),
      'https://academia.motusdao.org'
    )
    assert.equal(
      resolveBrowserRequestOrigin(
        headers({ origin: 'https://academia.motusdao.org' })
      ),
      'https://academia.motusdao.org'
    )
  })

  it('does not let a query origin override a disallowed browser origin', () => {
    assert.equal(
      resolveBrowserRequestOrigin(
        headers({ referer: 'https://evil.example/academia' }),
        'https://academia.motusdao.org'
      ),
      null
    )
    assert.equal(
      resolveBrowserRequestOrigin(headers({}), 'https://academia.motusdao.org'),
      'https://academia.motusdao.org'
    )
  })

  it('validates the SIWE URI host as well as the domain', () => {
    assert.doesNotThrow(() =>
      assertAllowedSiweUri('https://academia.motusdao.org/academia/escucha-clinica-patrones')
    )
    assert.throws(
      () => assertAllowedSiweUri('https://evil.example/login'),
      (error: unknown) => error instanceof AuthError && error.statusCode === 401
    )
    assert.throws(
      () => assertAllowedSiweUri(undefined),
      (error: unknown) => error instanceof AuthError && error.statusCode === 401
    )
  })
})
