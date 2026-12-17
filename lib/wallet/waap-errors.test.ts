import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  describeWaapError,
  formatWaapLoginError,
  isRecoverableWaapSdkError,
  isWaapLoginCancellation,
} from './waap-errors'

describe('WaaP login error handling', () => {
  it('keeps useful fields from a WaaPError-like rejection', () => {
    const error = Object.assign(new Error('Request was cancelled'), {
      name: 'WaaPError',
      code: 'cancelled',
    })
    assert.deepEqual(describeWaapError(error), {
      name: 'WaaPError',
      code: 'cancelled',
      message: 'Request was cancelled',
    })
    assert.equal(isWaapLoginCancellation(error), true)
    assert.equal(formatWaapLoginError(error).message, 'Inicio de sesión cancelado')
  })

  it('handles plain object rejections without rendering [object Object]', () => {
    assert.deepEqual(describeWaapError({ code: 'user_rejected', message: 'User rejected' }), {
      name: null,
      code: 'user_rejected',
      message: 'User rejected',
    })
    assert.equal(isWaapLoginCancellation({ code: 'user_rejected' }), true)
    assert.equal(isWaapLoginCancellation({ code: 'policy_rejected' }), false)
    assert.equal(formatWaapLoginError({}).message, 'No se pudo iniciar sesión con Human Tech.')
    assert.equal(
      isWaapLoginCancellation({ message: 'User closed the Human Tech modal' }),
      true
    )
    assert.equal(isWaapLoginCancellation(new Error('User rejected the request')), true)
  })

  it('does not classify non-cancellation errors as cancellations', () => {
    assert.equal(
      isWaapLoginCancellation({ code: 'policy_rejected', message: 'Policy rejected' }),
      false
    )
    assert.equal(
      formatWaapLoginError({ code: 'policy_rejected', message: 'Policy rejected' }).message,
      'Policy rejected'
    )
  })

  it('keeps the existing recoverable encoding-error check', () => {
    assert.equal(
      isRecoverableWaapSdkError(new Error('The encoded data was not valid (invalid codepoint).')),
      true
    )
    assert.equal(isRecoverableWaapSdkError(new Error('Network timeout')), false)
  })
})
