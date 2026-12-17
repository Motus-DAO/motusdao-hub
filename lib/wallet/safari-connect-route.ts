/**
 * Safari iOS connect routing.
 *
 * Thirdweb is the primary login choice when available; WaaP (Human Tech)
 * remains available for existing accounts. Do not silently choose based on
 * the user agent.
 */

export function isIosSafari(): boolean {
  if (typeof navigator === 'undefined') return false

  const ua = navigator.userAgent
  const isIOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const isSafari =
    /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|Chrome|Chromium/i.test(ua)

  return isIOS && isSafari
}

export function shouldPreemptWaapWithThirdweb(): boolean {
  return false
}

export function getDefaultLoginProvider(): 'waap' | 'thirdweb' {
  return 'thirdweb'
}

export type ConnectRoute =
  | 'waap'
  | 'thirdweb_preempt'
  | 'thirdweb_manual_fallback'
  | 'thirdweb_modal_choice'

export function resolveConnectRoute(
  provider: 'waap' | 'thirdweb',
  choseAlternate: boolean
): ConnectRoute {
  if (provider === 'waap') return 'waap'
  if (choseAlternate) return 'thirdweb_manual_fallback'
  if (shouldPreemptWaapWithThirdweb()) return 'thirdweb_preempt'
  return 'thirdweb_modal_choice'
}