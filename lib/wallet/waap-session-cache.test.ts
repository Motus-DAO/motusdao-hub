import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  cachedWaapEmail,
  readCachedWaapUserForAddress,
} from './waap-session-cache'

const WALLET = '0x1111111111111111111111111111111111111111'
const OTHER = '0x2222222222222222222222222222222222222222'

describe('WaaP cached email ownership', () => {
  it('restores email only for the wallet that owns the cache entry', () => {
    const raw = JSON.stringify({
      id: 'waap_11111111',
      email: { address: 'member@example.com' },
      wallet: { address: WALLET },
    })

    assert.equal(readCachedWaapUserForAddress(raw, WALLET)?.email?.address, 'member@example.com')
    assert.equal(readCachedWaapUserForAddress(raw, OTHER), null)
  })

  it('rejects legacy caches without an address and malformed JSON', () => {
    const legacy = JSON.stringify({ id: 'waap_legacy', email: { address: 'old@example.com' } })
    assert.equal(readCachedWaapUserForAddress(legacy, WALLET), null)
    assert.equal(readCachedWaapUserForAddress('{bad json', WALLET), null)
    assert.equal(readCachedWaapUserForAddress(null, WALLET), null)
  })

  it('reads google email fallback for display', () => {
    assert.equal(
      cachedWaapEmail({ id: 'waap_1', google: { email: 'member@example.com' } }),
      'member@example.com'
    )
  })
})
