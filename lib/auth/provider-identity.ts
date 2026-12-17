import { createThirdwebClient } from 'thirdweb'
import { getUser } from 'thirdweb/wallets'
import { getThirdwebClientId } from '@/lib/wallet/config'

/**
 * Server-side provider identity evidence.
 *
 * Thirdweb exposes a server-only `getUser` API (it requires a secret key) that
 * returns the email linked to an in-app wallet. The current email is accepted
 * only when it is also present in one of the account's linked profiles.
 *
 * Human Tech's browser SDK can call `requestEmail()` to get a provider-verified
 * address, but it does not expose a signed attestation or a server endpoint we
 * can verify. That value is therefore only a UI prefill; WaaP accounts continue
 * through the OTP flow.
 */
export type ProviderEmailEvidence = {
  provider: 'thirdweb'
  email: string
  source: 'thirdweb_user'
}

type ThirdwebUserLike = {
  email?: string | null
  profiles?: Array<{
    details?: {
      email?: string | null
    } | null
  }> | null
} | null | undefined

const THIRDWEB_LOOKUP_TIMEOUT_MS = 5_000

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), ms)
      }),
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

export function extractVerifiedThirdwebEmail(user: ThirdwebUserLike): string | null {
  const rawEmail = user?.email?.trim().toLowerCase()
  if (!rawEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) return null

  const profileEmails = (user?.profiles ?? [])
    .map((profile) => profile?.details?.email?.trim().toLowerCase())
    .filter((value): value is string => Boolean(value))

  // A top-level email without a linked email-bearing profile is not enough
  // evidence to skip the OTP flow.
  return profileEmails.includes(rawEmail) ? rawEmail : null
}

function createThirdwebServerClient() {
  const secretKey = process.env.THIRDWEB_SECRET_KEY?.trim()
  if (!secretKey) return null
  const clientId = getThirdwebClientId()

  try {
    return createThirdwebClient(
      clientId ? { secretKey, clientId } : { secretKey }
    )
  } catch (error) {
    console.warn(
      '[auth/provider-identity] Thirdweb server client unavailable:',
      error instanceof Error ? error.message : 'unknown error'
    )
    return null
  }
}

export async function resolveVerifiedProviderEmail(params: {
  authProvider?: string | null
  eoaAddress?: string | null
}): Promise<ProviderEmailEvidence | null> {
  if (params.authProvider !== 'thirdweb' || !params.eoaAddress) return null

  const client = createThirdwebServerClient()
  if (!client) return null

  // The fallback can carry either an in-app wallet or an external address
  // linked to a Thirdweb user. Try both server queries.
  const queries: Array<() => Promise<ThirdwebUserLike>> = [
    () => getUser({ client, walletAddress: params.eoaAddress! }),
    () => getUser({ client, externalWalletAddress: params.eoaAddress! }),
  ]

  for (const query of queries) {
    try {
      const email = extractVerifiedThirdwebEmail(
        await withTimeout(query(), THIRDWEB_LOOKUP_TIMEOUT_MS)
      )
      if (email) {
        return { provider: 'thirdweb', email, source: 'thirdweb_user' }
      }
    } catch (error) {
      console.warn(
        '[auth/provider-identity] Thirdweb user lookup failed:',
        error instanceof Error ? error.message : 'unknown error'
      )
    }
  }

  return null
}
