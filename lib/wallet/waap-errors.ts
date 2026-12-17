/**
 * Legacy WaaP/Reown builds can throw non-fatal UTF-8 decode errors. Keep this
 * list deliberately narrow: transport, handshake, and configuration failures
 * must remain visible to callers and diagnostics.
 */
function errorToString(input: unknown): string {
  if (!input) return ''
  if (input instanceof Error) {
    return `${input.message || ''} ${input.name || ''} ${input.stack || ''}`
  }
  if (typeof input === 'object') {
    try {
      return JSON.stringify(input)
    } catch {
      return String(input)
    }
  }
  return String(input)
}

export function isRecoverableWaapSdkError(input: unknown): boolean {
  const str = errorToString(input)
  if (!str) return false

  return (
    str.includes('invalid codepoint') ||
    str.includes('missing continuation byte') ||
    str.includes('unexpected continuation byte') ||
    str.includes('strings/5.7.0')
  )
}

/** @deprecated Use isRecoverableWaapSdkError */
export const isWaaPEncodingError = isRecoverableWaapSdkError
export type WaapErrorDetails = {
  name: string | null
  code: string | null
  message: string
}

function messageFromError(input: unknown): string {
  if (input instanceof Error) return input.message || ''
  if (input && typeof input === 'object' && 'message' in input) {
    const message = (input as { message?: unknown }).message
    if (typeof message === 'string') return message
  }
  if (typeof input === 'string') return input
  return ''
}

function nameFromError(input: unknown): string | null {
  if (input instanceof Error && input.name) return input.name
  if (input && typeof input === 'object' && 'name' in input) {
    const name = (input as { name?: unknown }).name
    if (typeof name === 'string' && name) return name
  }
  return null
}

function codeFromError(input: unknown): string | null {
  if (input && typeof input === 'object' && 'code' in input) {
    const code = (input as { code?: unknown }).code
    if (typeof code === 'string' || typeof code === 'number') return String(code)
  }
  return null
}

/**
 * WaaP rejects with both Error instances and plain SDK/iframe objects. Keep the
 * useful fields explicit so Next's dev overlay does not only print `{}`.
 */
export function describeWaapError(input: unknown): WaapErrorDetails {
  return {
    name: nameFromError(input),
    code: codeFromError(input),
    message: messageFromError(input),
  }
}

export function isWaapLoginCancellation(input: unknown): boolean {
  const { code, message } = describeWaapError(input)
  const normalizedCode = code?.toLowerCase()
  return (
    normalizedCode === 'cancelled' ||
    normalizedCode === 'canceled' ||
    normalizedCode === 'user_cancelled' ||
    normalizedCode === 'user_canceled' ||
    normalizedCode === 'user_rejected' ||
    /cancel|closed|user rejected/i.test(message)
  )
}

export function formatWaapLoginError(input: unknown): Error {
  const { message } = describeWaapError(input)

  if (message.includes("reading 'open'")) {
    return new Error(
      'WalletConnect no está disponible en esta página. Usa email u otra red social en Human Tech, ' +
        'o Rabby/MetaMask como extensión. En producción hace falta NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID en Vercel.'
    )
  }

  if (isWaapLoginCancellation(input)) {
    return new Error('Inicio de sesión cancelado')
  }

  if (input instanceof Error && input.message) return input

  return new Error(message || 'No se pudo iniciar sesión con Human Tech.')
}
