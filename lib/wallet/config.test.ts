import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import {
  DEFAULT_WALLETCONNECT_PROJECT_ID,
  getConfiguredWalletProvider,
  getThirdwebClientId,
  getWalletConnectProjectId,
  isThirdwebFallbackEnabled,
} from './config'

const envKeys = [
  'NEXT_PUBLIC_WALLET_PROVIDER',
  'NEXT_PUBLIC_THIRDWEB_CLIENT_ID',
  'NEXT_PUBLIC_THIRDWEB_FALLBACK_ENABLED',
  'NEXT_PUBLIC_APP_URL',
  'NEXT_PUBLIC_THIRDWEB_PASSKEY_DOMAIN',
  'NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID',
  'NEXT_PUBLIC_WALLET_CONNECT_PROJECT_ID',
] as const

function snapshotEnv(): Record<(typeof envKeys)[number], string | undefined> {
  return Object.fromEntries(envKeys.map((key) => [key, process.env[key]])) as Record<
    (typeof envKeys)[number],
    string | undefined
  >
}

function restoreEnv(snapshot: Record<(typeof envKeys)[number], string | undefined>) {
  for (const key of envKeys) {
    const value = snapshot[key]
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
}

describe('getConfiguredWalletProvider', () => {
  afterEach(() => {
    delete process.env.NEXT_PUBLIC_WALLET_PROVIDER
  })

  it('defaults to waap when unset', () => {
    assert.equal(getConfiguredWalletProvider(), 'waap')
  })

  it('returns thirdweb when configured', () => {
    process.env.NEXT_PUBLIC_WALLET_PROVIDER = 'thirdweb'
    assert.equal(getConfiguredWalletProvider(), 'thirdweb')
  })

  it('falls back to waap for invalid values', () => {
    process.env.NEXT_PUBLIC_WALLET_PROVIDER = 'not-a-provider'
    assert.equal(getConfiguredWalletProvider(), 'waap')
  })

  it('maps legacy privy env to waap', () => {
    process.env.NEXT_PUBLIC_WALLET_PROVIDER = 'privy'
    assert.equal(getConfiguredWalletProvider(), 'waap')
  })
})

describe('getThirdwebClientId', () => {
  it('returns trimmed client id when set', () => {
    const snapshot = snapshotEnv()
    process.env.NEXT_PUBLIC_THIRDWEB_CLIENT_ID = '  abc123  '
    try {
      assert.equal(getThirdwebClientId(), 'abc123')
    } finally {
      restoreEnv(snapshot)
    }
  })
})

describe('getWalletConnectProjectId', () => {
  it('uses the configured project id when present', () => {
    const snapshot = snapshotEnv()
    process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID = '  wc_env  '
    delete process.env.NEXT_PUBLIC_WALLET_CONNECT_PROJECT_ID
    try {
      assert.equal(getWalletConnectProjectId(), 'wc_env')
    } finally {
      restoreEnv(snapshot)
    }
  })

  it('falls back to the public app project id when env is missing', () => {
    const snapshot = snapshotEnv()
    delete process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID
    delete process.env.NEXT_PUBLIC_WALLET_CONNECT_PROJECT_ID
    try {
      assert.equal(getWalletConnectProjectId(), DEFAULT_WALLETCONNECT_PROJECT_ID)
    } finally {
      restoreEnv(snapshot)
    }
  })
})

describe('getThirdwebPasskeyDomain', () => {
  it('leaves the RP ID unset by default so each browser host is used', async () => {
    const { getThirdwebPasskeyDomain } = await import('./config')
    const snapshot = snapshotEnv()
    process.env.NEXT_PUBLIC_APP_URL = 'https://app.motusdao.org'
    delete process.env.NEXT_PUBLIC_THIRDWEB_PASSKEY_DOMAIN
    try {
      assert.equal(getThirdwebPasskeyDomain(), undefined)
    } finally {
      restoreEnv(snapshot)
    }
  })

  it('uses an explicit shared passkey domain when configured', async () => {
    const { getThirdwebPasskeyDomain } = await import('./config')
    const snapshot = snapshotEnv()
    process.env.NEXT_PUBLIC_THIRDWEB_PASSKEY_DOMAIN = '  MotusDAO.org  '
    try {
      assert.equal(getThirdwebPasskeyDomain(), 'motusdao.org')
    } finally {
      restoreEnv(snapshot)
    }
  })
})

describe('isThirdwebFallbackEnabled', () => {
  it('is on for waap default with client id', () => {
    const snapshot = snapshotEnv()
    delete process.env.NEXT_PUBLIC_WALLET_PROVIDER
    delete process.env.NEXT_PUBLIC_THIRDWEB_FALLBACK_ENABLED
    process.env.NEXT_PUBLIC_THIRDWEB_CLIENT_ID = 'abc'
    try {
      assert.equal(isThirdwebFallbackEnabled(), true)
    } finally {
      restoreEnv(snapshot)
    }
  })

  it('is off when explicitly disabled', () => {
    const snapshot = snapshotEnv()
    process.env.NEXT_PUBLIC_THIRDWEB_CLIENT_ID = 'abc'
    process.env.NEXT_PUBLIC_THIRDWEB_FALLBACK_ENABLED = 'false'
    try {
      assert.equal(isThirdwebFallbackEnabled(), false)
    } finally {
      restoreEnv(snapshot)
    }
  })
})