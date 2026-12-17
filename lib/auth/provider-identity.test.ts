import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  extractVerifiedThirdwebEmail,
  resolveVerifiedProviderEmail,
} from './provider-identity'

describe('verified provider email evidence', () => {
  it('accepts an email only when a linked profile contains the same address', () => {
    assert.equal(
      extractVerifiedThirdwebEmail({
        email: 'Member@Example.com',
        profiles: [{ details: { email: 'member@example.com' } }],
      }),
      'member@example.com'
    )
  })

  it('rejects a top-level email without a matching linked profile', () => {
    assert.equal(
      extractVerifiedThirdwebEmail({
        email: 'member@example.com',
        profiles: [{ details: { email: 'other@example.com' } }],
      }),
      null
    )
    assert.equal(extractVerifiedThirdwebEmail({ email: 'member@example.com' }), null)
  })

  it('rejects malformed or missing emails', () => {
    assert.equal(extractVerifiedThirdwebEmail(null), null)
    assert.equal(
      extractVerifiedThirdwebEmail({
        email: 'not-an-email',
        profiles: [{ details: { email: 'not-an-email' } }],
      }),
      null
    )
  })

  it('does not treat a client-only WaaP email as server evidence', async () => {
    assert.equal(
      await resolveVerifiedProviderEmail({
        authProvider: 'waap',
        eoaAddress: '0x1111111111111111111111111111111111111111',
      }),
      null
    )
  })
})
