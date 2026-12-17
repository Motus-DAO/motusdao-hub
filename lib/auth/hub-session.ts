export const UNLINKED_WALLET_CODE = 'UNLINKED_WALLET'
export const ALREADY_REGISTERED_CODE = 'ALREADY_REGISTERED'

export type HubSessionSnapshot = {
  authenticated: boolean
  userId: string | null
  eoaAddress: string | null
}

export type ProfileSessionAccess =
  | { status: 'unauthenticated' }
  | { status: 'unlinked' }
  | { status: 'ok'; userId: string }

export type ProfileLoadErrorKind =
  | 'not_found'
  | 'unlinked'
  | 'unauthorized'
  | 'forbidden'
  | 'generic'

/** Cookie wallet and the wallet WaaP has connected right now. */
export function sessionBelongsToWallet(
  sessionEoa: string | null | undefined,
  currentEoa: string | null | undefined
): boolean {
  if (!sessionEoa || !currentEoa) return false
  return sessionEoa.toLowerCase() === currentEoa.toLowerCase()
}

export function shouldBootstrapHubSession(input: {
  walletReady: boolean
  walletAuthenticated: boolean
  currentEoa: string | null
  session: HubSessionSnapshot | null
  /** When true, never auto-SIWE the connected wallet (link step-up uses its own nonce). */
  walletLinkMode?: boolean
}): boolean {
  if (input.walletLinkMode) {
    return false
  }
  if (!input.walletReady || !input.walletAuthenticated || !input.currentEoa) {
    return false
  }

  const session = input.session
  if (!session?.authenticated || !session.eoaAddress) {
    return true
  }

  return session.eoaAddress.toLowerCase() !== input.currentEoa.toLowerCase()
}

export async function runHubSessionBootstrap(input: {
  walletReady: boolean
  walletAuthenticated: boolean
  currentEoa: string | null
  session: HubSessionSnapshot | null
  establish: () => Promise<boolean>
}): Promise<'ready' | 'bootstrapped' | 'skipped' | 'failed'> {
  if (
    !shouldBootstrapHubSession({
      walletReady: input.walletReady,
      walletAuthenticated: input.walletAuthenticated,
      currentEoa: input.currentEoa,
      session: input.session,
    })
  ) {
    if (input.session?.authenticated && input.session.userId) {
      return 'ready'
    }
    return 'skipped'
  }

  try {
    const ok = await input.establish()
    return ok ? 'bootstrapped' : 'failed'
  } catch {
    return 'failed'
  }
}

/**
 * Purchase/enrollment flows need a verified SIWE session *and* a Hub user
 * behind it. A verified session with `userId: null` means the signer wallet
 * is not linked to any account (different login method, another wallet, or a
 * soft-deleted user), so retrying the signature can never succeed.
 */
export type EnrollSessionGate = 'ready' | 'unlinked' | 'missing'

export function resolveEnrollSessionGate(
  session: { authenticated: boolean; userId: string | null } | null | undefined
): EnrollSessionGate {
  if (!session?.authenticated) return 'missing'
  if (!session.userId) return 'unlinked'
  return 'ready'
}

/** Result of a successful SIWE: normal access, minimal account setup, or a lost cookie. */
export type SignedSessionAction = 'ready' | 'complete_account' | 'missing_session'

export function resolveSignedSessionAction(
  session: { authenticated: boolean; userId: string | null } | null | undefined
): SignedSessionAction {
  if (!session?.authenticated) return 'missing_session'
  if (!session.userId) return 'complete_account'
  return 'ready'
}

/** Locked ES copy for the two dead-end states above (no "firma de nuevo" loops). */
export const ENROLL_SESSION_COPY: Record<
  Exclude<EnrollSessionGate, 'ready'>,
  string
> = {
  unlinked:
    'Tu sesión necesita completar la configuración de la cuenta para continuar. Vuelve a intentarlo.',
  missing:
    'Firmaste tu wallet, pero el navegador no guardó la sesión. Activa las cookies (o evita el modo privado) y vuelve a firmar.',
}

export function resolveProfileSessionAccess(
  session: HubSessionSnapshot | null
): ProfileSessionAccess {
  if (!session?.authenticated) {
    return { status: 'unauthenticated' }
  }

  if (!session.userId) {
    return { status: 'unlinked' }
  }

  return { status: 'ok', userId: session.userId }
}

export function classifyProfileLoadError(
  status: number,
  code?: string | null
): ProfileLoadErrorKind {
  if (status === 404) return 'not_found'
  if (status === 403) return 'forbidden'
  if (status === 401 && code === UNLINKED_WALLET_CODE) return 'unlinked'
  if (status === 401) return 'unauthorized'
  return 'generic'
}

export function shouldShowCompleteRegistration(
  kind: ProfileLoadErrorKind
): boolean {
  return kind === 'not_found'
}

export function profileLoadErrorMessage(kind: ProfileLoadErrorKind): string {
  switch (kind) {
    case 'not_found':
      return 'Perfil no encontrado. Por favor completa el registro primero.'
    case 'unlinked':
      return 'Estamos terminando de configurar tu cuenta. Intenta de nuevo en unos segundos.'
    case 'unauthorized':
      return 'Necesitas verificar tu sesión para ver el perfil.'
    case 'forbidden':
      return 'No tienes permiso para ver este perfil.'
    default:
      return 'Error al cargar el perfil'
  }
}

export const PROFILE_WALLET_READY_TIMEOUT_MS = 12_000
export const SIWE_SESSION_LOADING_TIMEOUT_MS = 15_000
/** Max wait for eth_accounts / personal_sign during explicit SIWE (WaaP can hang forever). */
export const SIWE_SIGN_TIMEOUT_MS = 45_000

export type SiweSessionStateKind = 'loading' | 'ready' | 'needs_signature' | 'no_wallet'

export type ProfileAccessGateKind =
  | 'wallet_loading'
  | 'unauthenticated'
  | 'session_loading'
  | 'needs_signature'
  | 'profile_loading'
  | 'error'
  | 'ready'

export function resolveProfileAccessGate(input: {
  walletReady: boolean
  walletAuthenticated: boolean
  walletTimedOut?: boolean
  sessionState: SiweSessionStateKind
  signing: boolean
  profileLoading: boolean
  error: string | null
  hasProfileName: boolean
}): ProfileAccessGateKind {
  if (!input.walletReady) {
    return input.walletTimedOut ? 'unauthenticated' : 'wallet_loading'
  }

  if (!input.walletAuthenticated) {
    return 'unauthenticated'
  }

  if (input.sessionState === 'no_wallet') {
    return 'needs_signature'
  }

  if (input.signing || input.sessionState === 'needs_signature') {
    return 'needs_signature'
  }

  if (input.sessionState === 'loading') {
    return 'session_loading'
  }

  if (input.profileLoading) {
    return 'profile_loading'
  }

  if (input.error && !input.hasProfileName) {
    return 'error'
  }

  return 'ready'
}

export function profileAccessGateCopy(kind: ProfileAccessGateKind): {
  title: string
  description: string
} {
  switch (kind) {
    case 'wallet_loading':
      return {
        title: 'Conectando wallet',
        description: 'Estamos restaurando tu sesión de wallet. Esto suele tardar unos segundos.',
      }
    case 'unauthenticated':
      return {
        title: 'Inicia sesión para ver tu perfil',
        description:
          'No hay una wallet conectada. Inicia sesión para cargar tu perfil. Si acabas de borrar cookies, vuelve a conectar tu cuenta.',
      }
    case 'session_loading':
      return {
        title: 'Verificando sesión',
        description: 'Comprobamos que tu wallet coincida con tu cuenta de MotusDAO.',
      }
    case 'needs_signature':
      return {
        title: 'Confirma tu sesión',
        description:
          'Tu wallet está conectada, pero falta firmar un mensaje de verificación (Sign-In with Ethereum). No cuesta gas ni mueve fondos.',
      }
    case 'profile_loading':
      return {
        title: 'Cargando perfil',
        description: 'Obteniendo tu información de MotusDAO.',
      }
    default:
      return {
        title: 'No se pudo cargar el perfil',
        description: 'Intenta de nuevo. Si el problema continúa, cierra sesión y vuelve a entrar.',
      }
  }
}
