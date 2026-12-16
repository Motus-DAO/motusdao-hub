import { randomInt } from 'crypto'
import type { AuthProvider } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { AuthError } from './errors'
import { NONCE_TTL_MS } from './constants'
import { normalizeLinkedWalletAddress } from './linked-wallets'
import { MOTUS_PRIVACY_POLICY_VERSION } from '@/lib/legal/constants'
import { sendResendEmail, supportMailFromAddress } from '@/lib/support-mail'
import { toInputJson } from '@/lib/prisma-json'

/**
 * Minimal Academia account creation.
 *
 * Identity is proven by a valid SIWE session (wallet) plus an email code
 * delivered out-of-band. The browser's declared email is only a destination;
 * it never proves ownership. The code lives in the existing AuthNonce table
 * (expiry + single-use) keyed by wallet + email, so no schema migration is
 * needed.
 */

export const ACADEMY_EMAIL_CHALLENGE_PREFIX = 'academy-email'
const ACADEMY_EMAIL_CODE_TTL_MS = NONCE_TTL_MS

export type AcademyAccountIdentityLookup = {
  id: string
  email: string
  eoaAddress: string
  deletedAt: Date | null
}

export type AcademyAccountDecision =
  | { status: 'create' }
  | { status: 'existing'; userId: string }
  | {
      status: 'conflict'
      code: 'SOFT_DELETED' | 'EMAIL_IN_USE' | 'WALLET_IN_USE' | 'IDENTITY_CONFLICT'
      message: string
    }

export type MinimalAcademyAccountResult = {
  userId: string
  created: boolean
}

export function normalizeAcademyEmail(email: string): string {
  return email.trim().toLowerCase()
}

export function isValidAcademyEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeAcademyEmail(email))
}

export function academyEmailChallengeKey(address: string, email: string): string {
  return `${ACADEMY_EMAIL_CHALLENGE_PREFIX}:${address.toLowerCase()}:${normalizeAcademyEmail(email)}`
}

export function decideAcademyAccount(input: {
  userByEmail: AcademyAccountIdentityLookup | null
  userByWallet: AcademyAccountIdentityLookup | null
}): AcademyAccountDecision {
  const { userByEmail, userByWallet } = input

  if (userByEmail?.deletedAt || userByWallet?.deletedAt) {
    return {
      status: 'conflict',
      code: 'SOFT_DELETED',
      message:
        'Esta cuenta está desactivada. Escribe a soporte para recuperar el acceso; no crearemos una cuenta nueva.',
    }
  }

  if (userByEmail && userByWallet && userByEmail.id !== userByWallet.id) {
    return {
      status: 'conflict',
      code: 'IDENTITY_CONFLICT',
      message:
        'Este correo y esta wallet pertenecen a cuentas distintas. Escribe a soporte para revisarlo.',
    }
  }

  if (userByEmail && !userByWallet) {
    return {
      status: 'conflict',
      code: 'EMAIL_IN_USE',
      message:
        'Este correo ya tiene una cuenta. Entra con el método original y vincula esta wallet desde tu perfil.',
    }
  }

  if (userByWallet && !userByEmail) {
    return {
      status: 'conflict',
      code: 'WALLET_IN_USE',
      message:
        'Esta wallet ya está vinculada a una cuenta con otro correo. Inicia sesión con tu método original o escribe a soporte.',
    }
  }

  if (userByEmail && userByWallet) {
    return { status: 'existing', userId: userByEmail.id }
  }

  return { status: 'create' }
}

function normalizeAcademyWallet(address: string): string {
  try {
    return normalizeLinkedWalletAddress(address)
  } catch {
    throw new AuthError(401, 'La sesión de wallet no es válida. Vuelve a iniciar sesión.')
  }
}

async function lookupAcademyAccount(
  email: string,
  address: string
): Promise<{
  userByEmail: AcademyAccountIdentityLookup | null
  userByWallet: AcademyAccountIdentityLookup | null
}> {
  const select = {
    id: true,
    email: true,
    eoaAddress: true,
    deletedAt: true,
  } as const

  const [userByEmail, userByWallet] = await Promise.all([
    prisma.user.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
      select,
    }),
    prisma.user.findFirst({
      where: { eoaAddress: { equals: address, mode: 'insensitive' } },
      select,
    }),
  ])

  return { userByEmail, userByWallet }
}

function conflictFromDecision(decision: Extract<AcademyAccountDecision, { status: 'conflict' }>) {
  return new AuthError(409, decision.message, decision.code)
}

function generateEmailCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, '0')
}

async function issueAcademyEmailChallenge(address: string, email: string): Promise<string> {
  const key = academyEmailChallengeKey(address, email)
  const expiresAt = new Date(Date.now() + ACADEMY_EMAIL_CODE_TTL_MS)

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = generateEmailCode()
    try {
      await prisma.$transaction([
        prisma.authNonce.deleteMany({
          where: {
            OR: [{ address: key }, { expiresAt: { lt: new Date() } }],
          },
        }),
        prisma.authNonce.create({
          data: { address: key, nonce: code, expiresAt },
        }),
      ])
      return code
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') continue
      throw error
    }
  }

  throw new AuthError(503, 'No se pudo generar el código de verificación. Intenta de nuevo.')
}

function accountVerificationEmail(code: string): { html: string; text: string } {
  const minutes = Math.round(ACADEMY_EMAIL_CODE_TTL_MS / 60_000)
  return {
    html: `
      <div style="font-family:Inter,Arial,sans-serif;line-height:1.5;color:#111">
        <h2>Verifica tu correo para comprar en Academia MotusDAO</h2>
        <p>Usa este código para crear tu cuenta de Academia:</p>
        <p style="font-size:28px;font-weight:700;letter-spacing:6px">${code}</p>
        <p>El código vence en ${minutes} minutos y solo puede usarse una vez.</p>
        <p>Si no lo solicitaste, puedes ignorar este mensaje.</p>
      </div>
    `,
    text: `Tu código de verificación de Academia MotusDAO es ${code}. Vence en ${minutes} minutos y solo puede usarse una vez. Si no lo solicitaste, ignora este mensaje.`,
  }
}

export async function requestAcademyEmailCode(params: {
  address: string
  email: string
}): Promise<{ status: 'sent' } | { status: 'existing'; userId: string }> {
  const email = normalizeAcademyEmail(params.email)
  if (!isValidAcademyEmail(email)) {
    throw new AuthError(400, 'Escribe un correo electrónico válido.')
  }

  const address = normalizeAcademyWallet(params.address)
  const lookup = await lookupAcademyAccount(email, address)
  const decision = decideAcademyAccount(lookup)

  if (decision.status === 'existing') {
    return decision
  }
  if (decision.status === 'conflict') {
    throw conflictFromDecision(decision)
  }

  if (!process.env.RESEND_API_KEY?.trim()) {
    throw new AuthError(
      503,
      'El correo de verificación no está configurado en este entorno. Escribe a soporte para crear tu cuenta.'
    )
  }

  const code = await issueAcademyEmailChallenge(address, email)
  const key = academyEmailChallengeKey(address, email)

  try {
    const content = accountVerificationEmail(code)
    await sendResendEmail({
      from: supportMailFromAddress(),
      to: [email],
      subject: 'Tu código de verificación de Academia MotusDAO',
      html: content.html,
      text: content.text,
    })
  } catch (error) {
    await prisma.authNonce
      .deleteMany({ where: { address: key, nonce: code } })
      .catch(() => undefined)
    console.error(
      '[auth/academy-account] verification email failed:',
      error instanceof Error ? error.message : 'unknown error'
    )
    throw new AuthError(
      503,
      'No pudimos enviar el correo de verificación. Intenta de nuevo o escribe a soporte.'
    )
  }

  return { status: 'sent' }
}

export async function verifyAcademyEmailCode(params: {
  address: string
  email: string
  code: string
}): Promise<void> {
  const key = academyEmailChallengeKey(params.address, params.email)
  const code = params.code.trim()

  const record = await prisma.authNonce.findFirst({
    where: {
      address: key,
      nonce: code,
      expiresAt: { gt: new Date() },
    },
    select: { id: true },
  })

  if (!record) {
    // Any bad attempt invalidates the outstanding challenge so a 6-digit code
    // cannot be brute-forced within its lifetime.
    await prisma.authNonce.deleteMany({ where: { address: key } }).catch(() => undefined)
    throw new AuthError(
      400,
      'Código inválido o expirado. Solicita uno nuevo.',
      'INVALID_EMAIL_CODE'
    )
  }

  const deleted = await prisma.authNonce.deleteMany({ where: { id: record.id } })
  if (deleted.count !== 1) {
    throw new AuthError(
      400,
      'Código inválido o expirado. Solicita uno nuevo.',
      'INVALID_EMAIL_CODE'
    )
  }
}

export async function createMinimalAcademyAccount(params: {
  address: string
  email: string
  code: string
  consentToTerms: boolean
  consentToPrivacy: boolean
  authProvider?: AuthProvider | null
  authProviderId?: string | null
}): Promise<MinimalAcademyAccountResult> {
  const email = normalizeAcademyEmail(params.email)
  if (!isValidAcademyEmail(email)) {
    throw new AuthError(400, 'Escribe un correo electrónico válido.')
  }
  if (params.consentToTerms !== true || params.consentToPrivacy !== true) {
    throw new AuthError(
      400,
      'Debes aceptar los términos y la política de privacidad.',
      'CONSENT_REQUIRED'
    )
  }

  const address = normalizeAcademyWallet(params.address)

  // Idempotent retry: the wallet already resolves to an account, so refresh
  // its session without creating or re-linking anything.
  const existingForWallet = await prisma.user.findFirst({
    where: {
      eoaAddress: { equals: address, mode: 'insensitive' },
      deletedAt: null,
    },
    select: { id: true },
  })
  if (existingForWallet) {
    return { userId: existingForWallet.id, created: false }
  }

  await verifyAcademyEmailCode({ address, email, code: params.code })

  const lookup = await lookupAcademyAccount(email, address)
  const decision = decideAcademyAccount(lookup)
  if (decision.status === 'existing') {
    return { userId: decision.userId, created: false }
  }
  if (decision.status === 'conflict') {
    throw conflictFromDecision(decision)
  }

  try {
    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email,
          eoaAddress: address,
          role: 'usuario',
          registrationCompleted: false,
          authProvider: params.authProvider ?? null,
          authProviderId: params.authProviderId?.trim() || null,
        },
        select: { id: true },
      })

      await tx.linkedWallet.create({
        data: { userId: created.id, address, isPrimary: true },
      })

      await tx.consentRecord.create({
        data: {
          userId: created.id,
          consentToTerms: true,
          consentToPrivacy: true,
          source: 'academy',
          policyVersion: MOTUS_PRIVACY_POLICY_VERSION,
          locale: 'es',
          scope: toInputJson({ context: 'academy-account' }),
        },
      })

      return created
    })

    return { userId: user.id, created: true }
  } catch (error) {
    if ((error as { code?: string }).code !== 'P2002') throw error

    const retryLookup = await lookupAcademyAccount(email, address)
    const retryDecision = decideAcademyAccount(retryLookup)
    if (retryDecision.status === 'existing') {
      return { userId: retryDecision.userId, created: false }
    }
    if (retryDecision.status === 'conflict') {
      throw conflictFromDecision(retryDecision)
    }
    throw new AuthError(
      409,
      'No se pudo crear la cuenta porque hubo un intento simultáneo. Intenta de nuevo.',
      'IDENTITY_CONFLICT'
    )
  }
}
