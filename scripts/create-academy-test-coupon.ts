/**
 * Creates a one-use 100%-off Stripe promotion code for Academy checkout E2E
 * tests. Stripe couples promotion codes to an account mode: a test-mode code
 * is invalid in live Checkout, and a live-mode code is invalid in test Checkout.
 *
 * Local (test-mode key):
 *   npx tsx --env-file=.env.local scripts/create-academy-test-coupon.ts
 *
 * Production (live-mode key, must be supplied by the operator):
 *   npx tsx --env-file=.env.production.local scripts/create-academy-test-coupon.ts --confirm-live
 *
 * Promotion codes are one-use and expire after 24 hours by default.
 */
import { randomBytes } from 'node:crypto'
import { getStripeClient, getStripeSecretKey } from '../lib/stripe'

const args = process.argv.slice(2)

function flag(name: string): boolean {
  return args.includes(name)
}

function argValue(name: string): string | undefined {
  const index = args.indexOf(name)
  return index >= 0 ? args[index + 1] : undefined
}

async function main() {
  const secretKey = getStripeSecretKey()
  if (!secretKey) {
    throw new Error('STRIPE_SECRET_KEY is not configured. Load .env.local or the production env file first.')
  }

  const mode = secretKey.startsWith('sk_live_')
    ? 'live'
    : secretKey.startsWith('sk_test_')
      ? 'test'
      : 'unknown'
  if (mode === 'unknown') {
    throw new Error('STRIPE_SECRET_KEY is neither sk_live_ nor sk_test_; refusing to create a coupon.')
  }
  if (mode === 'live' && !flag('--confirm-live')) {
    throw new Error(
      'Refusing to create a LIVE 100% coupon without --confirm-live. This creates a real promotion code in the live Stripe account.'
    )
  }

  const hoursRaw = argValue('--hours') ?? '24'
  const hours = Number(hoursRaw)
  if (!Number.isFinite(hours) || hours <= 0 || hours > 72) {
    throw new Error('Use --hours with a value greater than 0 and at most 72.')
  }

  const code = (argValue('--code') ?? `MOTUS-ACADEMIA-100-${randomBytes(3).toString('hex').toUpperCase()}`)
    .trim()
    .toUpperCase()
  if (!code) throw new Error('The promotion code cannot be empty.')

  const stripe = getStripeClient()
  const expiresAt = Math.floor(Date.now() / 1000) + Math.round(hours * 60 * 60)
  const metadata = {
    purpose: 'academy_e2e_100_percent',
    environment: mode,
  }

  const coupon = await stripe.coupons.create({
    name: `MotusDAO Academy E2E 100% (${mode})`,
    percent_off: 100,
    duration: 'once',
    metadata,
  })

  const promotionCode = await stripe.promotionCodes.create({
    promotion: { type: 'coupon', coupon: coupon.id },
    code,
    max_redemptions: 1,
    expires_at: expiresAt,
    metadata,
  })

  console.log(
    JSON.stringify(
      {
        mode,
        promotionCode: promotionCode.code,
        promotionCodeId: promotionCode.id,
        couponId: coupon.id,
        percentOff: coupon.percent_off,
        duration: coupon.duration,
        maxRedemptions: promotionCode.max_redemptions,
        expiresAt: new Date(expiresAt * 1000).toISOString(),
        note:
          mode === 'live'
            ? 'LIVE code: use only for the production E2E test and delete it afterward.'
            : 'TEST code: it will not work in live Stripe Checkout.',
      },
      null,
      2
    )
  )
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
