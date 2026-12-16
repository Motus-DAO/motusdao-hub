import { AuthError } from './errors'

/**
 * Origins allowed to host Academia/Hub auth flows. Request headers are only
 * trusted after their host matches this allowlist; canonical Motus hosts are
 * always included and preview domains must be declared explicitly through
 * SIWE_ALLOWED_DOMAINS.
 */
const CANONICAL_MOTUS_HOSTS = ['app.motusdao.org', 'academia.motusdao.org'] as const

const LOCAL_HOSTS = [
  'localhost:3000',
  'localhost:3001',
  '127.0.0.1:3000',
  '127.0.0.1:3001',
] as const

function normalizeHost(host: string): string {
  return host.trim().toLowerCase().replace(/\.$/, '')
}

function hostFromUrl(value: string | undefined): string | null {
  if (!value) return null
  try {
    return normalizeHost(new URL(value).host)
  } catch {
    return null
  }
}

export function getAllowedHosts(): Set<string> {
  const hosts = new Set<string>(CANONICAL_MOTUS_HOSTS)

  for (const value of [
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.NEXT_PUBLIC_SITE_URL,
  ]) {
    const host = hostFromUrl(value)
    if (host) hosts.add(host)
  }

  const extra = process.env.SIWE_ALLOWED_DOMAINS?.split(',') ?? []
  for (const entry of extra) {
    const trimmed = entry.trim()
    if (!trimmed) continue
    const host = trimmed.includes('://') ? hostFromUrl(trimmed) : normalizeHost(trimmed)
    if (host) hosts.add(host)
  }

  if (process.env.NODE_ENV !== 'production') {
    for (const host of LOCAL_HOSTS) hosts.add(host)
  }

  return hosts
}

/** Canonical origin used when a request origin is missing or not allowed. */
export function getAppOrigin(): string {
  for (const value of [
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.NEXT_PUBLIC_SITE_URL,
  ]) {
    if (!value) continue
    try {
      return new URL(value).origin
    } catch {
      // ignore malformed env
    }
  }
  return 'http://localhost:3000'
}

export function isAllowedOrigin(candidate: string): boolean {
  try {
    const url = new URL(candidate)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return false
    if (
      process.env.NODE_ENV === 'production' &&
      url.protocol !== 'https:' &&
      url.hostname !== 'localhost' &&
      url.hostname !== '127.0.0.1'
    ) {
      return false
    }
    return getAllowedHosts().has(normalizeHost(url.host))
  } catch {
    return false
  }
}

/** Use the candidate only when it is allowlisted; otherwise the canonical app origin. */
export function resolveAllowedOrigin(candidate?: string | null): string {
  if (candidate && isAllowedOrigin(candidate)) {
    return new URL(candidate).origin
  }
  return getAppOrigin()
}

type HeaderReader = { get(name: string): string | null }

/**
 * Rebuild the request origin from forwarding headers. Callers must validate
 * the result against the allowlist before using it.
 */
export function originFromRequestHeaders(headers: HeaderReader): string | null {
  const forwardedHost = headers.get('x-forwarded-host')?.split(',')[0]?.trim()
  const host = forwardedHost || headers.get('host')?.split(',')[0]?.trim()
  if (!host) return null

  const forwardedProto = headers.get('x-forwarded-proto')?.split(',')[0]?.trim()
  const isLocal = host.startsWith('localhost') || host.startsWith('127.0.0.1')
  const proto = forwardedProto || (isLocal ? 'http' : 'https')

  try {
    return new URL(`${proto}://${host}`).origin
  } catch {
    return null
  }
}

/** Browser-facing origin from Origin/Referer. Used for SIWE domain issuance. */
export function originFromBrowserHeaders(headers: HeaderReader): string | null {
  const candidate = headers.get('origin') || headers.get('referer')
  if (!candidate) return null
  try {
    return new URL(candidate).origin
  } catch {
    return null
  }
}

/**
 * Resolve the allowed browser origin for SIWE issuance without trusting
 * forwarded host headers. If a browser Origin/Referer is present but not
 * allowed, do not let a client-supplied query origin override it.
 */
export function resolveBrowserRequestOrigin(
  headers: HeaderReader,
  requestedOrigin?: string | null
): string | null {
  const browserOrigin = originFromBrowserHeaders(headers)
  if (browserOrigin) {
    return isAllowedOrigin(browserOrigin) ? browserOrigin : null
  }

  if (!requestedOrigin) return null
  try {
    const origin = new URL(requestedOrigin).origin
    return isAllowedOrigin(origin) ? origin : null
  } catch {
    return null
  }
}

/**
 * State-changing auth requests must not come from an arbitrary origin.
 * Requests without Origin/Referer (curl, server-side) pass; the host-only
 * SameSite session cookie still protects browser requests.
 */
export function assertAllowedMutationOrigin(headers: HeaderReader): void {
  const candidate = headers.get('origin') || headers.get('referer')
  if (!candidate) return

  let origin: string
  try {
    origin = new URL(candidate).origin
  } catch {
    throw new AuthError(403, 'Request origin is not allowed')
  }

  if (!isAllowedOrigin(origin)) {
    throw new AuthError(403, 'Request origin is not allowed')
  }
}
