import type Stripe from 'stripe'
import {
  getSubscriptionCurrentPeriodEnd,
  isCompletedZeroTotalCheckout,
} from '@/lib/academy/stripe-api-helpers'
import { normalizeBillingInterval } from '@/lib/academy/enrollment-access'
import { fulfillStripeCourseCheckout } from '@/lib/academy/stripe-fulfillment'
import { extractStripeCheckoutEmail, sendGuestClaimEmail } from '@/lib/academy/guest-checkout'
import { prisma } from '@/lib/prisma'
import { SITE_URL } from '@/lib/constants'
import { getStripeClient } from '@/lib/stripe'

export async function stripeSessionToFulfillmentParams(session: Stripe.Checkout.Session) {
  const orderId = session.metadata?.orderId
  const userId = session.metadata?.userId?.trim() || null
  const guestCheckout = session.metadata?.guestCheckout === 'true'
  const courseId = session.metadata?.courseId
  const billingInterval = normalizeBillingInterval(session.metadata?.billingInterval)

  if (!orderId || !courseId || (!userId && !guestCheckout)) {
    throw new Error('Stripe session missing metadata')
  }

  const guestEmail = userId ? null : extractStripeCheckoutEmail(session)
  if (!userId && !guestEmail) {
    throw new Error('Guest checkout missing customer email')
  }

  if (session.mode === 'subscription') {
    if (session.payment_status !== 'paid' && session.payment_status !== 'no_payment_required') {
      throw new Error('Payment not completed')
    }

    const subscriptionId =
      typeof session.subscription === 'string' ? session.subscription : session.subscription?.id

    if (!subscriptionId) {
      throw new Error('Stripe subscription missing from checkout session')
    }

    const stripe = getStripeClient()
    const subscription = await stripe.subscriptions.retrieve(subscriptionId)
    const amountTotal = session.amount_total ?? subscription.items.data[0]?.price?.unit_amount
    const currency = session.currency ?? subscription.items.data[0]?.price?.currency

    if (amountTotal == null || !currency) {
      throw new Error('Stripe subscription missing amount or currency')
    }

    return {
      orderId,
      userId,
      guestEmail,
      courseId,
      amount: amountTotal / 100,
      currency: currency.toUpperCase(),
      stripeSessionId: session.id,
      stripePaymentIntentId:
        typeof session.payment_intent === 'string'
          ? session.payment_intent
          : session.payment_intent?.id,
      stripeSubscriptionId: subscription.id,
      accessExpiresAt: getSubscriptionCurrentPeriodEnd(subscription),
      billingInterval,
    }
  }

  if (session.payment_status !== 'paid' && !isCompletedZeroTotalCheckout(session)) {
    throw new Error('Payment not completed')
  }

  const amountTotal = session.amount_total
  const currency = session.currency
  if (amountTotal == null || !currency) {
    throw new Error('Stripe session missing amount or currency')
  }

  return {
    orderId,
    userId,
    guestEmail,
    courseId,
    amount: amountTotal / 100,
    currency: currency.toUpperCase(),
    stripeSessionId: session.id,
    stripePaymentIntentId:
      typeof session.payment_intent === 'string'
        ? session.payment_intent
        : session.payment_intent?.id,
    billingInterval,
  }
}

export async function fulfillCourseFromStripeSession(session: Stripe.Checkout.Session) {
  const params = await stripeSessionToFulfillmentParams(session)
  const result = await fulfillStripeCourseCheckout(params)

  if (!result.guestClaimToken || !params.guestEmail) {
    return result
  }

  const metadata =
    result.order.metadata &&
    typeof result.order.metadata === 'object' &&
    !Array.isArray(result.order.metadata)
      ? (result.order.metadata as Record<string, unknown>)
      : {}
  const courseItem = result.order.items.find((item) => item.type === 'course')
  const courseTitle = courseItem?.description ?? 'Tu curso de Academia'
  const returnOrigin =
    typeof metadata.returnOrigin === 'string' &&
    metadata.returnOrigin.startsWith('http')
      ? metadata.returnOrigin
      : SITE_URL

  try {
    await sendGuestClaimEmail({
      to: params.guestEmail,
      courseTitle,
      token: result.guestClaimToken,
      origin: returnOrigin,
    })
    await prisma.order
      .update({
        where: { id: result.order.id },
        data: { guestClaimEmailSentAt: new Date() },
      })
      .catch(() => undefined)
  } catch (error) {
    // The payment is already safely recorded. The buyer can resend the claim
    // link from the success page or /academia/activar.
    console.error(
      '[guest-checkout] Failed to send claim email:',
      error instanceof Error ? error.message : 'unknown error'
    )
  }

  return result
}
