import { randomInt } from 'crypto'
import type { AuthProvider } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { AuthError } from './errors'
import { NONCE_TTL_MS } from './constants'
import {
  ensureLegacyUserHasPrimaryLink,
  linkWalletToUser,
  normalizeLinkedWalletAddress,
} from './linked-wallets'
import { MOTUS_PRIVACY_POLICY_VERSION } from '@/lib/legal/constants'
import { sendResendEmail, supportMailFromAddress } from '@/lib/support-mail'
import { toInputJson } from '@/lib/prisma-json'
import { minimalAccountProfileData } from './minimal-account-defaults'

/**
 * Minimal Hub account setup.
 *
 * A valid SIWE session proves wallet control. Email ownership is proven with
 * an out-of-band code (the browser/declared provider email is only a
 * destination, never proof). Creating a new account also creates its minimal
 * Profile and primary LinkedWallet in one transaction.
 *
 * The legacy /api/auth/academy-account routes import this module so Academy
 * and the rest of the Hub share one account-creation implementation.
 */

/** Kept for compatibility with challenges issued by the former Academy-only flow. */
export const ACCOUNT_SETUP_EMAIL_CHALLENGE_PREFIX = 'academy-email'
/** Separate challenge namespace so a new-account code cannot link an existing account. */
export const ACCOUNT_LINK_EMAIL_CHALLENGE_PREFIX = 'account-link-email'
const ACCOUNT_SETUP_EMAIL_CODE_TTL_MS = NONCE_TTL_MS

export type MinimalAccountIdentityLookup = {
  id: string
  email: string
  eoaAddress: string
  deletedAt: Date | null
}

export type MinimalAccountDecision =
  | { status: 'create' }
  | { status: 'existing'; userId: string }
  | {
      status: 'conflict'
      code: 'SOFT_DELETED' | 'EMAIL_IN_USE' | 'WALLET_IN_USE' | 'IDENTITY_CONFLICT'
      message: string
    }

export type MinimalAccountResult = {
  userId: string
  created: boolean
}

export type AccountLinkResult = {
  userId: string
  linked: true
}

export function normalizeAccountEmail(email: string): string {
  return email.trim().toLowerCase()
}

export function isValidAccountEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeAccountEmail(email))
}

function emailChallengeKey(prefix: string, address: string, email: string): string {
  return `${prefix}:${address.toLowerCase()}:${normalizeAccountEmail(email)}`
}

export function accountEmailChallengeKey(address: string, email: string): string {
  return emailChallengeKey(ACCOUNT_SETUP_EMAIL_CHALLENGE_PREFIX, address, email)
}

export function accountLinkEmailChallengeKey(address: string, email: string): string {
  return emailChallengeKey(ACCOUNT_LINK_EMAIL_CHALLENGE_PREFIX, address, email)
}

export function decideMinimalAccount(input: {
  userByEmail: MinimalAccountIdentityLookup | null
  userByWallet: MinimalAccountIdentityLookup | null
}): MinimalAccountDecision {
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
        'Este correo ya tiene una cuenta. Puedes vincular esta sesión de forma segura o entrar con el método original.',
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

function normalizeSetupWallet(address: string): string {
  try {
    return normalizeLinkedWalletAddress(address)
  } catch {
    throw new AuthError(401, 'La sesión de wallet no es válida. Vuelve a iniciar sesión.')
  }
}

const accountLookupSelect = {
  id: true,
  email: true,
  eoaAddress: true,
  deletedAt: true,
} as const

/**
 * Wallet lookup includes every LinkedWallet address, so a user whose primary
 * address differs from this signer can never be duplicated.
 */
async function lookupUserByWallet(address: string): Promise<MinimalAccountIdentityLookup | null> {
  return prisma.user.findFirst({
    where: {
      OR: [
        { eoaAddress: { equals: address, mode: 'insensitive' } },
        { linkedWallets: { some: { address } } },
      ],
    },
    select: accountLookupSelect,
  })
}

async function lookupMinimalAccount(
  email: string,
  address: string
): Promise<{
  userByEmail: MinimalAccountIdentityLookup | null
  userByWallet: MinimalAccountIdentityLookup | null
}> {
  const [userByEmail, userByWallet] = await Promise.all([
    prisma.user.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
      select: accountLookupSelect,
    }),
    lookupUserByWallet(address),
  ])

  return { userByEmail, userByWallet }
}

function conflictFromDecision(decision: Extract<MinimalAccountDecision, { status: 'conflict' }>) {
  return new AuthError(409, decision.message, decision.code)
}

function generateAccountEmailCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, '0')
}

async function issueEmailChallenge(
  prefix: string,
  address: string,
  email: string
): Promise<string> {
  const key = emailChallengeKey(prefix, address, email)
  const expiresAt = new Date(Date.now() + ACCOUNT_SETUP_EMAIL_CODE_TTL_MS)

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = generateAccountEmailCode()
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
  const minutes = Math.round(ACCOUNT_SETUP_EMAIL_CODE_TTL_MS / 60_000)
  return {
    html: `
      <div style="font-family:Inter,Arial,sans-serif;line-height:1.5;color:#111">
        <h2>Verifica tu correo para crear tu cuenta de MotusDAO</h2>
        <p>Usa este código para terminar de crear tu cuenta:</p>
        <p style="font-size:28px;font-weight:700;letter-spacing:6px">${code}</p>
        <p>El código vence en ${minutes} minutos y solo puede usarse una vez.</p>
        <p>Si no lo solicitaste, puedes ignorar este mensaje.</p>
      </div>
    `,
    text: `Tu código de verificación de MotusDAO es ${code}. Vence en ${minutes} minutos y solo puede usarse una vez. Si no lo solicitaste, ignora este mensaje.`,
  }
}

function accountLinkVerificationEmail(code: string): { html: string; text: string } {
  const minutes = Math.round(ACCOUNT_SETUP_EMAIL_CODE_TTL_MS / 60_000)
  return {
    html: `
      <div style="font-family:Inter,Arial,sans-serif;line-height:1.5;color:#111">
        <h2>Vincula una nueva wallet a tu cuenta de MotusDAO</h2>
        <p>Usa este código para confirmar la vinculación:</p>
        <p style="font-size:28px;font-weight:700;letter-spacing:6px">${code}</p>
        <p>El código vence en ${minutes} minutos y solo puede usarse una vez.</p>
        <p>Si no lo solicitaste, puedes ignorar este mensaje.</p>
      </div>
    `,
    text: `Tu código para vincular una wallet a tu cuenta de MotusDAO es ${code}. Vence en ${minutes} minutos y solo puede usarse una vez. Si no lo solicitaste, ignora este mensaje.`,
  }
}

async function sendEmailCode(params: {
  prefix: string
  address: string
  email: string
  subject: string
  content: (code: string) => { html: string; text: string }
  logLabel: string
}): Promise<void> {
  if (!process.env.RESEND_API_KEY?.trim()) {
    throw new AuthError(
      503,
      'El correo de verificación no está configurado en este entorno. Escribe a soporte para continuar.'
    )
  }

  const code = await issueEmailChallenge(params.prefix, params.address, params.email)
  const key = emailChallengeKey(params.prefix, params.address, params.email)
  const content = params.content(code)

  try {
    await sendResendEmail({
      from: supportMailFromAddress(),
      to: [params.email],
      subject: params.subject,
      html: content.html,
      text: content.text,
    })
  } catch (error) {
    await prisma.authNonce
      .deleteMany({ where: { address: key, nonce: code } })
      .catch(() => undefined)
    console.error(
      `[auth/account-setup] ${params.logLabel} failed:`,
      error instanceof Error ? error.message : 'unknown error'
    )
    throw new AuthError(
      503,
      'No pudimos enviar el correo de verificación. Intenta de nuevo o escribe a soporte.'
    )
  }
}

async function verifyEmailCode(params: {
  prefix: string
  address: string
  email: string
  code: string
}): Promise<void> {
  const key = emailChallengeKey(params.prefix, params.address, params.email)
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

export async function requestMinimalAccountEmailCode(params: {
  address: string
  email: string
}): Promise<{ status: 'sent' } | { status: 'existing'; userId: string }> {
  const email = normalizeAccountEmail(params.email)
  if (!isValidAccountEmail(email)) {
    throw new AuthError(400, 'Escribe un correo electrónico válido.')
  }

  const address = normalizeSetupWallet(params.address)
  const lookup = await lookupMinimalAccount(email, address)
  const decision = decideMinimalAccount(lookup)

  if (decision.status === 'existing') {
    return decision
  }
  if (decision.status === 'conflict') {
    throw conflictFromDecision(decision)
  }

  await sendEmailCode({
    prefix: ACCOUNT_SETUP_EMAIL_CHALLENGE_PREFIX,
    address,
    email,
    subject: 'Tu código de verificación de MotusDAO',
    content: accountVerificationEmail,
    logLabel: 'verification email',
  })
  return { status: 'sent' }
}

export async function verifyMinimalAccountEmailCode(params: {
  address: string
  email: string
  code: string
}): Promise<void> {
  await verifyEmailCode({
    prefix: ACCOUNT_SETUP_EMAIL_CHALLENGE_PREFIX,
    ...params,
  })
}

export async function findActiveAccountByEmail(
  email: string
): Promise<{ userId: string } | null> {
  const normalized = normalizeAccountEmail(email)
  if (!isValidAccountEmail(normalized)) return null

  const user = await prisma.user.findFirst({
    where: {
      email: { equals: normalized, mode: 'insensitive' },
      deletedAt: null,
    },
    select: { id: true },
  })

  return user ? { userId: user.id } : null
}

export async function requestAccountLinkEmailCode(params: {
  address: string
  email: string
}): Promise<{ status: 'sent' }> {
  const email = normalizeAccountEmail(params.email)
  if (!isValidAccountEmail(email)) {
    throw new AuthError(400, 'Escribe un correo electrónico válido.')
  }

  const address = normalizeSetupWallet(params.address)
  const target = await findActiveAccountByEmail(email)
  if (!target) {
    throw new AuthError(
      404,
      'No encontramos una cuenta con ese correo.',
      'ACCOUNT_NOT_FOUND'
    )
  }

  const walletUser = await lookupUserByWallet(address)
  if (walletUser?.deletedAt) {
    throw conflictFromDecision({
      status: 'conflict',
      code: 'SOFT_DELETED',
      message:
        'Esta cuenta está desactivada. Escribe a soporte para recuperar el acceso; no crearemos una cuenta nueva.',
    })
  }
  if (walletUser && walletUser.id !== target.userId) {
    throw conflictFromDecision({
      status: 'conflict',
      code: 'WALLET_IN_USE',
      message:
        'Esta wallet ya está vinculada a una cuenta con otro correo. Inicia sesión con tu método original o escribe a soporte.',
    })
  }

  await sendEmailCode({
    prefix: ACCOUNT_LINK_EMAIL_CHALLENGE_PREFIX,
    address,
    email,
    subject: 'Vincula una wallet a tu cuenta de MotusDAO',
    content: accountLinkVerificationEmail,
    logLabel: 'account link email',
  })
  return { status: 'sent' }
}

export async function verifyAccountLinkEmailCode(params: {
  address: string
  email: string
  code: string
}): Promise<void> {
  await verifyEmailCode({
    prefix: ACCOUNT_LINK_EMAIL_CHALLENGE_PREFIX,
    ...params,
  })
}

export function accountLinkNeedsEmailCode(params: {
  email: string
  providerVerifiedEmail?: string | null
}): boolean {
  const email = normalizeAccountEmail(params.email)
  const providerEmail = params.providerVerifiedEmail
    ? normalizeAccountEmail(params.providerVerifiedEmail)
    : null
  return providerEmail !== email
}

export async function linkWalletToExistingAccount(params: {
  address: string
  email: string
  code?: string
  /**
   * Server-verified provider email evidence. When it matches the target
   * account email, the provider has already proven mailbox ownership and no
   * second OTP is required. Never pass client input here.
   */
  providerVerifiedEmail?: string | null
}): Promise<AccountLinkResult> {
  const email = normalizeAccountEmail(params.email)
  if (!isValidAccountEmail(email)) {
    throw new AuthError(400, 'Escribe un correo electrónico válido.')
  }

  const address = normalizeSetupWallet(params.address)
  const target = await findActiveAccountByEmail(email)
  if (!target) {
    throw new AuthError(
      404,
      'No encontramos una cuenta con ese correo.',
      'ACCOUNT_NOT_FOUND'
    )
  }

  const walletUser = await lookupUserByWallet(address)
  if (walletUser?.deletedAt) {
    throw conflictFromDecision({
      status: 'conflict',
      code: 'SOFT_DELETED',
      message:
        'Esta cuenta está desactivada. Escribe a soporte para recuperar el acceso; no crearemos una cuenta nueva.',
    })
  }
  if (walletUser && walletUser.id !== target.userId) {
    throw conflictFromDecision({
      status: 'conflict',
      code: 'WALLET_IN_USE',
      message:
        'Esta wallet ya está vinculada a una cuenta con otro correo. Inicia sesión con tu método original o escribe a soporte.',
    })
  }

  const providerEmail = params.providerVerifiedEmail
    ? normalizeAccountEmail(params.providerVerifiedEmail)
    : null
  if (
    accountLinkNeedsEmailCode({
      email,
      providerVerifiedEmail: providerEmail,
    })
  ) {
    const code = params.code?.trim()
    if (!code) {
      throw new AuthError(
        400,
        'Confirma tu correo con un código.',
        'EMAIL_CODE_REQUIRED'
      )
    }
    await verifyAccountLinkEmailCode({ address, email, code })
  }

  // Preserve the target account's existing primary identity. Only backfill a
  // legacy primary link when the account has no LinkedWallet rows at all.
  const linkedWalletCount = await prisma.linkedWallet.count({
    where: { userId: target.userId },
  })
  if (linkedWalletCount === 0) {
    await ensureLegacyUserHasPrimaryLink(target.userId)
  }
  await linkWalletToUser({ userId: target.userId, address })

  return { userId: target.userId, linked: true }
}

export async function createMinimalAccount(params: {
  address: string
  email: string
  code?: string
  /**
   * Must come from server-side verified evidence (resolveVerifiedProviderEmail
   * or a validated emailed claim token), never directly from client input.
   * It is checked against the requested email below.
   */
  providerVerifiedEmail?: string | null
  consentToTerms: boolean
  consentToPrivacy: boolean
  authProvider?: AuthProvider | null
  authProviderId?: string | null
}): Promise<MinimalAccountResult> {
  const email = normalizeAccountEmail(params.email)
  if (!isValidAccountEmail(email)) {
    throw new AuthError(400, 'Escribe un correo electrónico válido.')
  }
  if (params.consentToTerms !== true || params.consentToPrivacy !== true) {
    throw new AuthError(
      400,
      'Debes aceptar los términos y la política de privacidad.',
      'CONSENT_REQUIRED'
    )
  }

  const address = normalizeSetupWallet(params.address)

  // Idempotent retry: the wallet already resolves to an active account, so
  // refresh its session without asking for a code again.
  const existingForWallet = await lookupUserByWallet(address)
  if (existingForWallet) {
    if (existingForWallet.deletedAt) {
      throw conflictFromDecision({
        status: 'conflict',
        code: 'SOFT_DELETED',
        message:
          'Esta cuenta está desactivada. Escribe a soporte para recuperar el acceso; no crearemos una cuenta nueva.',
      })
    }
    return { userId: existingForWallet.id, created: false }
  }

  const providerEmail = params.providerVerifiedEmail
    ? normalizeAccountEmail(params.providerVerifiedEmail)
    : null
  if (providerEmail !== email) {
    if (!params.code?.trim()) {
      throw new AuthError(
        400,
        'Confirma tu correo con un código.',
        'EMAIL_CODE_REQUIRED'
      )
    }
    await verifyMinimalAccountEmailCode({ address, email, code: params.code })
  }

  const lookup = await lookupMinimalAccount(email, address)
  const decision = decideMinimalAccount(lookup)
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

      await tx.profile.create({
        data: {
          userId: created.id,
          ...minimalAccountProfileData(),
        },
      })

      await tx.linkedWallet.create({
        data: { userId: created.id, address, isPrimary: true },
      })

      await tx.consentRecord.create({
        data: {
          userId: created.id,
          consentToTerms: true,
          consentToPrivacy: true,
          source: 'account_setup',
          policyVersion: MOTUS_PRIVACY_POLICY_VERSION,
          locale: 'es',
          scope: toInputJson({ context: 'account-setup' }),
        },
      })

      return created
    })

    return { userId: user.id, created: true }
  } catch (error) {
    if ((error as { code?: string }).code !== 'P2002') throw error

    const retryLookup = await lookupMinimalAccount(email, address)
    const retryDecision = decideMinimalAccount(retryLookup)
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
