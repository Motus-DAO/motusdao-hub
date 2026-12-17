import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { stripWebAuthnPermissions } from './waap-passkey-policy'

describe('stripWebAuthnPermissions', () => {
  it('removes WebAuthn permissions while keeping the rest', () => {
    assert.equal(
      stripWebAuthnPermissions(
        'clipboard-write; publickey-credentials-get; publickey-credentials-create'
      ),
      'clipboard-write'
    )
  })

  it('leaves unrelated iframe permissions untouched', () => {
    assert.equal(
      stripWebAuthnPermissions('autoplay; camera; microphone'),
      'autoplay; camera; microphone'
    )
  })

  it('returns an empty policy when only WebAuthn permissions are present', () => {
    assert.equal(
      stripWebAuthnPermissions('publickey-credentials-get; publickey-credentials-create'),
      ''
    )
  })
})
