import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  accountEmailChallengeKey,
  accountLinkEmailChallengeKey,
  accountLinkNeedsEmailCode,
  createMinimalAccount,
  decideMinimalAccount,
} from './account-setup'
import { minimalAccountProfileData } from './minimal-account-defaults'
import { AuthError } from './errors'

const WALLET = '0x1111111111111111111111111111111111111111'
const OTHER = '0x2222222222222222222222222222222222222222'

function lookup(
  overrides: Partial<{
    id: string
    email: string
    eoaAddress: string
    deletedAt: Date | null
  }> = {}
) {
  return {
    id: 'user_1',
    email: 'member@example.com',
    eoaAddress: WALLET,
    deletedAt: null,
    ...overrides,
  }
}

describe('shared minimal account setup', () => {
  it('creates only when neither email nor wallet resolves to a user', () => {
    assert.deepEqual(
      decideMinimalAccount({ userByEmail: null, userByWallet: null }),
      { status: 'create' }
    )
  })

  it('reuses the existing account when email and wallet point to the same user', () => {
    const user = lookup()
    assert.deepEqual(
      decideMinimalAccount({ userByEmail: user, userByWallet: user }),
      { status: 'existing', userId: user.id }
    )
  })

  it('never re-links an email owned by another wallet', () => {
    const decision = decideMinimalAccount({
      userByEmail: lookup(),
      userByWallet: null,
    })
    assert.equal(decision.status, 'conflict')
    assert.equal(decision.code, 'EMAIL_IN_USE')
    if (decision.status === 'conflict') {
      assert.match(decision.message, /vincular/i)
    }
  })

  it('never re-links a wallet owned by another email', () => {
    const decision = decideMinimalAccount({
      userByEmail: null,
      userByWallet: lookup({ email: 'other@example.com', eoaAddress: OTHER }),
    })
    assert.equal(decision.status, 'conflict')
    assert.equal(decision.code, 'WALLET_IN_USE')
  })

  it('refuses distinct users and soft-deleted accounts instead of merging', () => {
    const distinct = decideMinimalAccount({
      userByEmail: lookup(),
      userByWallet: lookup({ id: 'user_2', eoaAddress: OTHER }),
    })
    assert.equal(distinct.status, 'conflict')
    assert.equal(distinct.code, 'IDENTITY_CONFLICT')

    const deleted = decideMinimalAccount({
      userByEmail: lookup({ deletedAt: new Date() }),
      userByWallet: null,
    })
    assert.equal(deleted.status, 'conflict')
    assert.equal(deleted.code, 'SOFT_DELETED')
  })

  it('binds email challenges to the current wallet (legacy prefix preserved)', () => {
    assert.equal(
      accountEmailChallengeKey(WALLET, 'Member@Example.COM'),
      `academy-email:${WALLET}:member@example.com`
    )
  })

  it('skips the link code only when the server-verified provider email matches', () => {
    assert.equal(
      accountLinkNeedsEmailCode({
        email: 'Member@Example.com',
        providerVerifiedEmail: 'member@example.com',
      }),
      false
    )
    assert.equal(
      accountLinkNeedsEmailCode({
        email: 'member@example.com',
        providerVerifiedEmail: 'other@example.com',
      }),
      true
    )
    assert.equal(accountLinkNeedsEmailCode({ email: 'member@example.com' }), true)
  })

  it('keeps account-creation and account-link codes in separate namespaces', () => {
    const createKey = accountEmailChallengeKey(WALLET, 'Member@Example.COM')
    const linkKey = accountLinkEmailChallengeKey(WALLET, 'Member@Example.COM')
    assert.notEqual(createKey, linkKey)
    assert.match(linkKey, /^account-link-email:/)
  })

  it('creates the required minimal Profile shape for a new account', () => {
    const profile = minimalAccountProfileData()
    assert.equal(profile.nombre, '')
    assert.equal(profile.apellido, '')
    assert.equal(profile.telefono, '')
    assert.equal(profile.ciudad, '')
    assert.equal(profile.pais, '')
    assert.equal(profile.language, 'es')
    assert.ok(profile.fechaNacimiento instanceof Date)
  })

  it('rejects account creation without terms and privacy acceptance', async () => {
    await assert.rejects(
      () =>
        createMinimalAccount({
          address: WALLET,
          email: 'member@example.com',
          code: '123456',
          consentToTerms: false,
          consentToPrivacy: true,
        }),
      (error: unknown) =>
        error instanceof AuthError &&
        error.statusCode === 400 &&
        error.code === 'CONSENT_REQUIRED'
    )
  })
})
