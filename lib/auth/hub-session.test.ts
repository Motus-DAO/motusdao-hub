import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  classifyProfileLoadError,
  ENROLL_SESSION_COPY,
  profileAccessGateCopy,
  profileLoadErrorMessage,
  resolveEnrollSessionGate,
  resolveProfileAccessGate,
  resolveProfileSessionAccess,
  resolveSignedSessionAction,
  runHubSessionBootstrap,
  sessionBelongsToWallet,
  shouldBootstrapHubSession,
  shouldShowCompleteRegistration,
  UNLINKED_WALLET_CODE,
} from './hub-session'
import {
  decideOnboardingIdentity,
  shouldMutateUserOnOnboarding,
} from '../onboarding-identity'

const ORIGINAL_EOA = '0x1111111111111111111111111111111111111111'
const OTHER_EOA = '0x2222222222222222222222222222222222222222'

describe('Hub session + /perfil auth', () => {
  it('WaaP authenticated + no motus_session → auto-bootstrap succeeds', async () => {
    let establishCalls = 0
    const result = await runHubSessionBootstrap({
      walletReady: true,
      walletAuthenticated: true,
      currentEoa: ORIGINAL_EOA,
      session: null,
      establish: async () => {
        establishCalls += 1
        return true
      },
    })

    assert.equal(shouldBootstrapHubSession({
      walletReady: true,
      walletAuthenticated: true,
      currentEoa: ORIGINAL_EOA,
      session: null,
    }), true)
    assert.equal(result, 'bootstrapped')
    assert.equal(establishCalls, 1)
  })

  it('Valid Hub session → /perfil loads normally (no bootstrap, session.userId access)', async () => {
    let establishCalls = 0
    const session = {
      authenticated: true,
      userId: 'user_admin',
      eoaAddress: ORIGINAL_EOA,
    }

    const result = await runHubSessionBootstrap({
      walletReady: true,
      walletAuthenticated: true,
      currentEoa: ORIGINAL_EOA,
      session,
      establish: async () => {
        establishCalls += 1
        return true
      },
    })

    assert.equal(result, 'ready')
    assert.equal(establishCalls, 0)
    assert.deepEqual(resolveProfileSessionAccess(session), {
      status: 'ok',
      userId: 'user_admin',
    })
    assert.equal(shouldShowCompleteRegistration('not_found'), true)
  })

  it('A Hub cookie for another wallet does not belong to the connected account', () => {
    assert.equal(sessionBelongsToWallet(ORIGINAL_EOA, ORIGINAL_EOA), true)
    assert.equal(sessionBelongsToWallet(ORIGINAL_EOA, OTHER_EOA), false)
    assert.equal(sessionBelongsToWallet(ORIGINAL_EOA.toUpperCase(), ORIGINAL_EOA), true)
    assert.equal(sessionBelongsToWallet(null, OTHER_EOA), false)
  })

  it('walletLinkMode blocks auto-bootstrap while a second wallet is connected', () => {
    const session = {
      authenticated: true,
      userId: 'user_admin',
      eoaAddress: ORIGINAL_EOA,
    }
    assert.equal(
      shouldBootstrapHubSession({
        walletReady: true,
        walletAuthenticated: true,
        currentEoa: OTHER_EOA,
        session,
        walletLinkMode: true,
      }),
      false
    )
  })

  it('Different wallet → 401/unlinked, never registration CTA', () => {
    const unlinkedSession = {
      authenticated: true,
      userId: null,
      eoaAddress: OTHER_EOA,
    }

    assert.equal(
      shouldBootstrapHubSession({
        walletReady: true,
        walletAuthenticated: true,
        currentEoa: OTHER_EOA,
        session: unlinkedSession,
      }),
      false
    )

    assert.deepEqual(resolveProfileSessionAccess(unlinkedSession), {
      status: 'unlinked',
    })

    const kind = classifyProfileLoadError(401, UNLINKED_WALLET_CODE)
    assert.equal(kind, 'unlinked')
    assert.equal(shouldShowCompleteRegistration(kind), false)
    assert.equal(
      profileLoadErrorMessage(kind).includes('Completar Registro'),
      false
    )
    assert.match(profileLoadErrorMessage(kind), /configurar tu cuenta/i)
    assert.doesNotMatch(profileLoadErrorMessage(kind), /0xd0563/i)

    const rebind = decideOnboardingIdentity({
      email: 'member@example.com',
      normalizedEoa: OTHER_EOA,
      userByEmail: {
        id: 'user_completed',
        email: 'member@example.com',
        eoaAddress: ORIGINAL_EOA,
        registrationCompleted: true,
      },
      userByEoa: null,
    })
    assert.equal(rebind.status, 'already_registered')
    assert.equal(shouldMutateUserOnOnboarding(rebind), false)
  })

  it('Deleted cookies / no wallet → unauthenticated gate, not infinite profile loading', () => {
    const gate = resolveProfileAccessGate({
      walletReady: true,
      walletAuthenticated: false,
      sessionState: 'loading',
      signing: false,
      profileLoading: true,
      error: null,
      hasProfileName: false,
    })
    assert.equal(gate, 'unauthenticated')
    assert.notEqual(profileAccessGateCopy(gate).title, 'Error')
  })

  it('Wallet ready timeout → login prompt instead of spinner', () => {
    const gate = resolveProfileAccessGate({
      walletReady: false,
      walletAuthenticated: false,
      walletTimedOut: true,
      sessionState: 'loading',
      signing: false,
      profileLoading: true,
      error: null,
      hasProfileName: false,
    })
    assert.equal(gate, 'unauthenticated')
  })

  it('Wallet connected (Thirdweb) but stale no_wallet → signature gate', () => {
    const gate = resolveProfileAccessGate({
      walletReady: true,
      walletAuthenticated: true,
      sessionState: 'no_wallet',
      signing: false,
      profileLoading: false,
      error: null,
      hasProfileName: false,
    })
    assert.equal(gate, 'needs_signature')
  })

  it('Needs SIWE signature → confirm-session gate, not Error + nested loading', () => {
    const gate = resolveProfileAccessGate({
      walletReady: true,
      walletAuthenticated: true,
      sessionState: 'needs_signature',
      signing: false,
      profileLoading: false,
      error: profileLoadErrorMessage('unauthorized'),
      hasProfileName: false,
    })
    assert.equal(gate, 'needs_signature')
    assert.match(profileAccessGateCopy(gate).title, /Confirma tu sesión/i)
    assert.doesNotMatch(profileAccessGateCopy(gate).title, /^Error$/)
  })

  it('Academy purchase: verified session with no user is "unlinked", never a sign-again loop', () => {
    assert.equal(
      resolveEnrollSessionGate({ authenticated: true, userId: 'user_1' }),
      'ready'
    )
    assert.equal(
      resolveEnrollSessionGate({ authenticated: true, userId: null }),
      'unlinked'
    )
    // No cookie after signing (Safari/private mode/cookies blocked).
    assert.equal(
      resolveEnrollSessionGate({ authenticated: false, userId: null }),
      'missing'
    )
    assert.equal(resolveEnrollSessionGate(null), 'missing')

    assert.match(ENROLL_SESSION_COPY.unlinked, /configuración de la cuenta/i)
    assert.doesNotMatch(ENROLL_SESSION_COPY.unlinked, /firmar de nuevo/i)
    assert.match(ENROLL_SESSION_COPY.missing, /cookies/i)
  })

  it('Post-SIWE outcome continues checkout, opens setup, or reports a lost session', () => {
    assert.equal(resolveSignedSessionAction({ authenticated: true, userId: 'user_1' }), 'ready')
    assert.equal(resolveSignedSessionAction({ authenticated: true, userId: null }), 'complete_account')
    assert.equal(resolveSignedSessionAction({ authenticated: false, userId: null }), 'missing_session')
    assert.equal(resolveSignedSessionAction(null), 'missing_session')
  })

  it('Signing in progress stays on signature gate, not Cargando perfil', () => {
    const gate = resolveProfileAccessGate({
      walletReady: true,
      walletAuthenticated: true,
      sessionState: 'needs_signature',
      signing: true,
      profileLoading: true,
      error: profileLoadErrorMessage('unauthorized'),
      hasProfileName: false,
    })
    assert.equal(gate, 'needs_signature')
  })
})
