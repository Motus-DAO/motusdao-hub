import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { buildWaapInitOptions } from './waap-config'

describe('WaaP official init config', () => {
  it('passes the project logo as a base64 data URL and sets legal links', () => {
    const options = buildWaapInitOptions({
      origin: 'https://academia.motusdao.org',
      legalBase: 'https://app.motusdao.org/',
      walletConnectProjectId: 'wc_project',
      logoDataUrl: 'data:image/svg+xml;base64,abc',
    })

    assert.equal(options.environment, 'production')
    assert.equal(options.project?.logo, 'data:image/svg+xml;base64,abc')
    assert.equal(options.project?.name, 'MotusDAO')
    assert.equal(options.project?.termsOfServiceUrl, 'https://app.motusdao.org/terms')
    assert.equal(options.project?.privacyPolicyUrl, 'https://app.motusdao.org/privacy')
    assert.equal(options.walletConnectProjectId, 'wc_project')
    assert.deepEqual(options.config?.authenticationMethods, [
      'email',
      'phone',
      'social',
      'wallet',
    ])
    assert.equal(options.config?.showSecured, true)
    assert.equal(options.config?.styles?.darkMode, true)
  })

  it('omits wallet login and the logo when their inputs are absent', () => {
    const options = buildWaapInitOptions({ origin: 'https://academia.motusdao.org' })
    assert.deepEqual(options.config?.authenticationMethods, ['email', 'phone', 'social'])
    assert.equal(options.walletConnectProjectId, undefined)
    assert.equal(options.project?.logo, undefined)
    assert.equal(options.project?.termsOfServiceUrl, 'https://academia.motusdao.org/terms')
  })
})
