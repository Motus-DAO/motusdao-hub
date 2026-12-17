import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { HUB_THIRDWEB_INAPP_AUTH_OPTIONS } from './thirdweb'

describe('HUB_THIRDWEB_INAPP_AUTH_OPTIONS', () => {
  it('offers email and social login without passkey', () => {
    assert.ok(!(HUB_THIRDWEB_INAPP_AUTH_OPTIONS as readonly string[]).includes('passkey'))
    assert.ok(HUB_THIRDWEB_INAPP_AUTH_OPTIONS.includes('email'))
    assert.ok(HUB_THIRDWEB_INAPP_AUTH_OPTIONS.includes('google'))
    assert.ok(HUB_THIRDWEB_INAPP_AUTH_OPTIONS.includes('x'))
  })
})