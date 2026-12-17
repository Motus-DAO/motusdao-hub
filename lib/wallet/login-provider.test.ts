import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { getLoginProviderOrder } from './login-provider'

describe('login provider order', () => {
  it('puts Thirdweb first and keeps WaaP available', () => {
    assert.deepEqual(
      getLoginProviderOrder({ configuredProvider: 'waap', thirdwebEnabled: true }),
      ['thirdweb', 'waap']
    )
  })

  it('falls back to WaaP when Thirdweb is unavailable', () => {
    assert.deepEqual(
      getLoginProviderOrder({ configuredProvider: 'waap', thirdwebEnabled: false }),
      ['waap']
    )
  })

  it('does not offer WaaP when the active provider tree is Thirdweb', () => {
    assert.deepEqual(
      getLoginProviderOrder({ configuredProvider: 'thirdweb', thirdwebEnabled: true }),
      ['thirdweb']
    )
  })
})
