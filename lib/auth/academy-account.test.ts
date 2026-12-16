import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  academyEmailChallengeKey,
  createMinimalAcademyAccount,
  decideAcademyAccount,
  isValidAcademyEmail,
  normalizeAcademyEmail,
} from './academy-account'
import { AuthError } from './errors'

const WALLET = '0x1111111111111111111111111111111111111111'
const OTHER = '0x2222222222222222222222222222222222222222'

function lookup(overrides: Partial<{ id: string; email: string; eoaAddress: string; deletedAt: Date | null }> = {}) {
  return {
    id: 'user_1',
    email: 'member@example.com',
    eoaAddress: WALLET,
    deletedAt: null,
    ...overrides,
  }
}

describe('minimal Academia account identity', () => {
  it('normalizes and validates email; challenge keys bind wallet + email', () => {
    assert.equal(normalizeAcademyEmail('  Member@Example.COM '), 'member@example.com')
    assert.equal(isValidAcademyEmail('member@example.com'), true)
    assert.equal(isValidAcademyEmail('no-es-correo'), false)
    assert.equal(
      academyEmailChallengeKey(WALLET, 'Member@Example.COM'),
      `academy-email:${WALLET}:member@example.com`
    )
  })

  it('creates only when neither email nor wallet resolves to a user', () => {
    assert.deepEqual(
      decideAcademyAccount({ userByEmail: null, userByWallet: null }),
      { status: 'create' }
    )
  })

  it('reuses an existing account when email and wallet point at the same user', () => {
    const user = lookup()
    assert.deepEqual(
      decideAcademyAccount({ userByEmail: user, userByWallet: user }),
      { status: 'existing', userId: user.id }
    )
  })

  it('never re-links an email already owned by another wallet', () => {
    const decision = decideAcademyAccount({
      userByEmail: lookup(),
      userByWallet: null,
    })
    assert.equal(decision.status, 'conflict')
    assert.equal(decision.code, 'EMAIL_IN_USE')
  })

  it('never re-links a wallet already owned by another email', () => {
    const decision = decideAcademyAccount({
      userByEmail: null,
      userByWallet: lookup({ email: 'other@example.com', eoaAddress: OTHER }),
    })
    assert.equal(decision.status, 'conflict')
    assert.equal(decision.code, 'WALLET_IN_USE')
  })

  it('refuses distinct users and soft-deleted accounts', () => {
    const distinct = decideAcademyAccount({
      userByEmail: lookup(),
      userByWallet: lookup({ id: 'user_2', eoaAddress: OTHER }),
    })
    assert.equal(distinct.status, 'conflict')
    assert.equal(distinct.code, 'IDENTITY_CONFLICT')

    const deleted = decideAcademyAccount({
      userByEmail: lookup({ deletedAt: new Date() }),
      userByWallet: null,
    })
    assert.equal(deleted.status, 'conflict')
    assert.equal(deleted.code, 'SOFT_DELETED')
  })

  it('rejects account creation without terms and privacy acceptance', async () => {
    await assert.rejects(
      () =>
        createMinimalAcademyAccount({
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
