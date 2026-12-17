import type { InitSilkOptions } from '@human.tech/waap-sdk/evm'

/**
 * Official WaaP init shape (docs.waap.human.tech/for-apps/start):
 * - `logo` is a base64/data URL, never a cross-origin fetch from the iframe.
 * - `wallet` auth method requires WalletConnect, so it is only offered when
 *   a project id exists.
 * - legal links live on the project profile, not inside our own modal chrome.
 */
export function buildWaapInitOptions(params: {
  origin?: string
  legalBase?: string
  walletConnectProjectId?: string
  logoDataUrl?: string | null
}): InitSilkOptions {
  const authenticationMethods: Array<'email' | 'phone' | 'social' | 'wallet'> =
    params.walletConnectProjectId
      ? ['email', 'phone', 'social', 'wallet']
      : ['email', 'phone', 'social']
  const legalBase = (params.legalBase ?? params.origin)?.replace(/\/$/, '')

  return {
    environment: 'production',
    config: {
      authenticationMethods,
      allowedSocials: ['google', 'twitter'],
      styles: { darkMode: true },
      showSecured: true,
    },
    project: {
      name: 'MotusDAO',
      entryTitle: 'Welcome to MotusDAO',
      ...(params.logoDataUrl ? { logo: params.logoDataUrl } : {}),
      ...(legalBase
        ? {
            termsOfServiceUrl: `${legalBase}/terms`,
            privacyPolicyUrl: `${legalBase}/privacy`,
          }
        : {}),
    },
    ...(params.walletConnectProjectId
      ? { walletConnectProjectId: params.walletConnectProjectId }
      : {}),
  }
}

/**
 * WaaP expects the project logo as a base64/data URL. Loading our own asset
 * through the app's origin avoids a blank logo inside the cross-origin frame.
 */
export async function loadWaapLogoDataUrl(): Promise<string | null> {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return null
  try {
    const response = await fetch('/logo.svg')
    if (!response.ok) return null
    const blob = await response.blob()
    if (typeof FileReader === 'undefined') return null
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader()
      reader.onload = () =>
        resolve(typeof reader.result === 'string' ? reader.result : null)
      reader.onerror = () => resolve(null)
      reader.readAsDataURL(blob)
    })
  } catch {
    return null
  }
}
