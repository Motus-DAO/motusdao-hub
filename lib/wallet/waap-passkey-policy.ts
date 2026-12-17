/**
 * WaaP's hosted login iframe always renders "Sign in with a passkey" when the
 * browser exposes a platform authenticator, independently of the configured
 * `authenticationMethods`. Motus Hub deliberately exposes email, social and
 * wallet login only.
 *
 * The iframe only shows the passkey button when its own feature policy allows
 * `publickey-credentials-get`. The WaaP SDK sets that permission through the
 * iframe's `allow` attribute; removing WebAuthn permissions while that
 * attribute is assigned hides the button without touching the hosted UI.
 * The patch only applies to WaaP/Silk iframes.
 */
const WAAP_IFRAME_IDS = new Set(['waap-wallet-iframe', 'silk-wallet-iframe'])
const PATCH_MARK = Symbol.for('motus.waapPasskeyPolicy')
const WEBAUTHN_PERMISSION_PREFIX = 'publickey-credentials-'

type PatchedIframePrototype = typeof HTMLIFrameElement.prototype & {
  [PATCH_MARK]?: boolean
}

/** Keep non-WebAuthn permissions from an iframe `allow` attribute. */
export function stripWebAuthnPermissions(allow: string): string {
  return allow
    .split(';')
    .map((token) => token.trim())
    .filter(
      (token) =>
        token.length > 0 && !token.toLowerCase().startsWith(WEBAUTHN_PERMISSION_PREFIX)
    )
    .join('; ')
}

/**
 * Must run before `initWaaP` creates its iframe. Safe to call repeatedly and
 * on the server (the DOM patch is a no-op without `window`).
 */
export function disableWaapPasskeyLogin(): void {
  if (typeof window === 'undefined' || typeof HTMLIFrameElement === 'undefined') {
    return
  }

  const prototype = HTMLIFrameElement.prototype as PatchedIframePrototype
  if (prototype[PATCH_MARK]) return

  const descriptor = Object.getOwnPropertyDescriptor(prototype, 'allow')
  if (!descriptor?.get || !descriptor.set) return

  const originalSet = descriptor.set

  Object.defineProperty(prototype, 'allow', {
    configurable: true,
    enumerable: descriptor.enumerable,
    get: descriptor.get,
    set(this: HTMLIFrameElement, value: string) {
      const isWaapIframe =
        WAAP_IFRAME_IDS.has(this.id) || Boolean(this.dataset?.waapOrigin)
      originalSet.call(
        this,
        isWaapIframe ? stripWebAuthnPermissions(String(value)) : value
      )
    },
  })

  prototype[PATCH_MARK] = true
}
