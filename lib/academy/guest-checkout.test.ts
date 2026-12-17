import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  buildGuestClaimUrl,
  canSendGuestClaimEmail,
  createGuestClaimToken,
  extractStripeCheckoutEmail,
  hashGuestClaimToken,
  isGuestCheckoutMetadata,
  maskGuestEmail,
  normalizeGuestEmail,
} from './guest-checkout'

describe('Guest Checkout helpers', () => {
  it('normalizes and validates the Stripe buyer email', () => {
    assert.equal(normalizeGuestEmail('  Buyer@Example.COM '), 'buyer@example.com')
    assert.equal(normalizeGuestEmail('not-an-email'), null)
    assert.equal(normalizeGuestEmail(null), null)
  })

  it('masks emails without exposing the full mailbox', () => {
    assert.equal(maskGuestEmail('buyer@example.com'), 'b***@example.com')
    assert.equal(maskGuestEmail('a@example.com'), 'a***@example.com')
    assert.equal(maskGuestEmail('broken'), '***')
  })

  it('creates opaque one-time tokens and only persists their hash', () => {
    const first = createGuestClaimToken()
    const second = createGuestClaimToken()
    assert.notEqual(first.token, second.token)
    assert.equal(first.token.length > 30, true)
    assert.equal(first.hash.length, 64)
    assert.equal(first.hash, hashGuestClaimToken(first.token))
    assert.notEqual(first.hash, first.token)
  })

  it('reads the email Stripe collected from customer details or customer_email', () => {
    assert.equal(
      extractStripeCheckoutEmail({
        customer_details: { email: 'Buyer@Example.com' },
        customer_email: null,
      } as never),
      'buyer@example.com'
    )
    assert.equal(
      extractStripeCheckoutEmail({
        customer_details: null,
        customer_email: 'fallback@example.com',
      } as never),
      'fallback@example.com'
    )
    assert.equal(
      extractStripeCheckoutEmail({
        customer_details: null,
        customer_email: null,
      } as never),
      null
    )
  })

  it('treats only userless sessions as guest checkouts', () => {
    assert.equal(isGuestCheckoutMetadata({ guestCheckout: 'true' }), true)
    assert.equal(
      isGuestCheckoutMetadata({ guestCheckout: 'true', userId: 'user_1' }),
      false
    )
    assert.equal(isGuestCheckoutMetadata({ userId: 'user_1' }), false)
    assert.equal(isGuestCheckoutMetadata(null), false)
  })

  it('issues claim URLs on the purchasing origin', () => {
    assert.equal(
      buildGuestClaimUrl('https://academia.motusdao.org/', 'abc+/='),
      'https://academia.motusdao.org/academia/activar?token=abc%2B%2F%3D'
    )
  })

  it('only sends claim mail for a paid, unclaimed order with an email', () => {
    assert.equal(
      canSendGuestClaimEmail({
        userId: null,
        status: 'paid',
        guestEmail: 'buyer@example.com',
      }),
      true
    )
    assert.equal(
      canSendGuestClaimEmail({
        userId: 'user_1',
        status: 'paid',
        guestEmail: 'buyer@example.com',
      }),
      false
    )
    assert.equal(
      canSendGuestClaimEmail({ userId: null, status: 'pending', guestEmail: 'buyer@example.com' }),
      false
    )
    assert.equal(
      canSendGuestClaimEmail({ userId: null, status: 'paid', guestEmail: null }),
      false
    )
  })
})
