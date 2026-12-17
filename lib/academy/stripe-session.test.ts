import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type Stripe from 'stripe'
import { isCompletedZeroTotalCheckout } from './stripe-api-helpers'
import { stripeSessionToFulfillmentParams } from './stripe-session'

function paymentSession(
  overrides: Partial<Stripe.Checkout.Session> = {}
): Stripe.Checkout.Session {
  return {
    id: 'cs_test_zero_total',
    mode: 'payment',
    status: 'complete',
    payment_status: 'no_payment_required',
    amount_total: 0,
    currency: 'mxn',
    payment_intent: null,
    metadata: {
      orderId: 'order_test',
      userId: 'user_test',
      courseId: 'course_test',
      billingInterval: 'one_time',
    },
    ...overrides,
  } as Stripe.Checkout.Session
}

describe('course checkout completion for $0 coupons', () => {
  describe('isCompletedZeroTotalCheckout', () => {
    it('accepts completed no_payment_required sessions with a zero total', () => {
      assert.equal(
        isCompletedZeroTotalCheckout({
          payment_status: 'no_payment_required',
          amount_total: 0,
          status: 'complete',
        }),
        true
      )
    })

    it('rejects open, nonzero, or still-unpaid sessions', () => {
      assert.equal(
        isCompletedZeroTotalCheckout({
          payment_status: 'no_payment_required',
          amount_total: 0,
          status: 'open',
        }),
        false
      )
      assert.equal(
        isCompletedZeroTotalCheckout({
          payment_status: 'no_payment_required',
          amount_total: 100,
          status: 'complete',
        }),
        false
      )
      assert.equal(
        isCompletedZeroTotalCheckout({
          payment_status: 'unpaid',
          amount_total: 0,
          status: 'complete',
        }),
        false
      )
    })
  })

  describe('stripeSessionToFulfillmentParams', () => {
    it('maps a completed $0 payment session to a zero-amount fulfillment', async () => {
      const params = await stripeSessionToFulfillmentParams(paymentSession())
      assert.equal(params.amount, 0)
      assert.equal(params.currency, 'MXN')
      assert.equal(params.stripeSessionId, 'cs_test_zero_total')
      assert.equal(params.stripePaymentIntentId, undefined)
      assert.equal(params.billingInterval, 'one_time')
    })

    it('still accepts a normal paid payment session', async () => {
      const params = await stripeSessionToFulfillmentParams(
        paymentSession({
          payment_status: 'paid',
          amount_total: 12000,
          payment_intent: 'pi_test_paid',
        })
      )
      assert.equal(params.amount, 120)
      assert.equal(params.stripePaymentIntentId, 'pi_test_paid')
    })

    it('rejects nonzero no_payment_required, open, and unpaid sessions', async () => {
      await assert.rejects(
        stripeSessionToFulfillmentParams(
          paymentSession({ amount_total: 100 })
        ),
        /Payment not completed/
      )
      await assert.rejects(
        stripeSessionToFulfillmentParams(paymentSession({ status: 'open' })),
        /Payment not completed/
      )
      await assert.rejects(
        stripeSessionToFulfillmentParams(
          paymentSession({ payment_status: 'unpaid', amount_total: 0 })
        ),
        /Payment not completed/
      )
    })
  })
})
