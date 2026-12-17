import { z } from 'zod'
import { MINIMAL_ACCOUNT_PROFILE_DEFAULTS } from '@/lib/auth/minimal-account-defaults'

export const ACADEMY_ACCOUNT_NAME_MAX_LENGTH = 120

/** The Academy account page edits only the account name through this endpoint. */
export const academyAccountUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(ACADEMY_ACCOUNT_NAME_MAX_LENGTH),
  })
  .strict()

export type AcademyAccountUpdateInput = z.infer<typeof academyAccountUpdateSchema>

export type AcademyProfileNameParts = {
  nombre: string
  apellido: string
}

export function splitAcademyDisplayName(
  fullName: string,
  current?: AcademyAccountProfile | null
): AcademyProfileNameParts {
  const normalized = fullName.trim().replace(/\s+/g, ' ')
  if (!normalized) return { nombre: '', apellido: '' }

  const currentNombre = current?.nombre?.trim() ?? ''
  const currentApellido = current?.apellido?.trim() ?? ''
  const currentFullName = [currentNombre, currentApellido].filter(Boolean).join(' ')

  if (currentFullName && normalized === currentFullName) {
    return { nombre: currentNombre, apellido: currentApellido }
  }

  // Preserve an existing compound surname when the user edits only their given name.
  if (
    currentApellido &&
    normalized.toLowerCase().endsWith(` ${currentApellido.toLowerCase()}`)
  ) {
    const nombre = normalized.slice(0, normalized.length - currentApellido.length).trim()
    if (nombre) return { nombre, apellido: currentApellido }
  }

  const parts = normalized.split(' ')
  if (parts.length === 1) return { nombre: parts[0], apellido: '' }

  return {
    nombre: parts.slice(0, -1).join(' '),
    apellido: parts[parts.length - 1],
  }
}

export type AcademyAccountProfile = {
  nombre?: string | null
  apellido?: string | null
  avatarUrl?: string | null
}

export function getAcademyDisplayName(profile: AcademyAccountProfile | null | undefined): string | null {
  const name = [profile?.nombre, profile?.apellido]
    .map((part) => part?.trim())
    .filter((part): part is string => Boolean(part))
    .join(' ')

  return name || null
}

export function isValidAcademyAvatarStoragePath(storagePath: string, eoaAddress: string): boolean {
  const owner = eoaAddress.trim().toLowerCase()
  if (!owner) return false
  if (!storagePath.toLowerCase().startsWith(`${owner}/`)) return false
  return /^[^/]+\/avatar\.(?:jpe?g|png|webp|gif)$/i.test(storagePath)
}

/** Required Profile columns when a minimal account/profile is created. */
export const ACADEMY_MINIMAL_PROFILE_DEFAULTS = MINIMAL_ACCOUNT_PROFILE_DEFAULTS

type AmountValue = { toString(): string } | string | number

export type AcademyAccountOrderInput = {
  id: string
  status: string
  currency: string
  totalAmount: AmountValue
  createdAt: Date
  items: Array<{
    description: string
    quantity: number
    totalAmount: AmountValue
    currency: string
  }>
  payments: Array<{
    provider: string
    status: string
  }>
}

export type AcademyAccountPurchase = {
  orderId: string
  status: string
  createdAt: string
  total: string
  currency: string
  items: Array<{
    description: string
    quantity: number
    total: string
    currency: string
  }>
  paymentProvider: string | null
  receiptAvailable: boolean
}

export type AcademyAccountWallet = {
  id: string
  address: string
  label: string | null
  isPrimary: boolean
}

export type AcademyAccountPayload = {
  account: {
    email: string
    name: string | null
    avatarUrl: string | null
  }
  wallets: AcademyAccountWallet[]
  sessionEoa: string | null
  purchases: AcademyAccountPurchase[]
}

export function buildAcademyAccountPayload(input: {
  email: string
  profile: AcademyAccountProfile | null | undefined
  orders: AcademyAccountOrderInput[]
  wallets?: AcademyAccountWallet[]
  sessionEoa?: string | null
}): AcademyAccountPayload {
  return {
    account: {
      email: input.email,
      name: getAcademyDisplayName(input.profile),
      avatarUrl: input.profile?.avatarUrl ?? null,
    },
    wallets: (input.wallets ?? []).map((wallet) => ({
      id: wallet.id,
      address: wallet.address,
      label: wallet.label,
      isPrimary: wallet.isPrimary,
    })),
    sessionEoa: input.sessionEoa ?? null,
    purchases: input.orders.map((order) => {
      const confirmedPayment = order.payments.find((payment) => payment.status === 'confirmed')
      return {
        orderId: order.id,
        status: order.status,
        createdAt: order.createdAt.toISOString(),
        total: order.totalAmount.toString(),
        currency: order.currency,
        items: order.items.map((item) => ({
          description: item.description,
          quantity: item.quantity,
          total: item.totalAmount.toString(),
          currency: item.currency,
        })),
        paymentProvider: confirmedPayment?.provider ?? null,
        receiptAvailable: Boolean(confirmedPayment),
      }
    }),
  }
}
