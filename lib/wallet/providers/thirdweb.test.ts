import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  getThirdwebInAppAuthOptions,
  HUB_THIRDWEB_INAPP_AUTH_OPTIONS,
} from './thirdweb'

describe('HUB_THIRDWEB_INAPP_AUTH_OPTIONS', () => {
  it('starts with email and social login, without passkey', () => {
    assert.ok(HUB_THIRDWEB_INAPP_AUTH_OPTIONS.includes('email'))
    assert.ok(HUB_THIRDWEB_INAPP_AUTH_OPTIONS.includes('google'))
    assert.ok(HUB_THIRDWEB_INAPP_AUTH_OPTIONS.includes('x'))
    assert.ok(!(HUB_THIRDWEB_INAPP_AUTH_OPTIONS as readonly string[]).includes('passkey'))
  })

  it('adds passkey only when the device already has one stored', () => {
    assert.ok(getThirdwebInAppAuthOptions(false).every((option) => option !== 'passkey'))
    assert.ok(getThirdwebInAppAuthOptions(true).includes('passkey'))
  })
})