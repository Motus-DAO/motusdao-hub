import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'

type IdRow = { id: string } | null

/**
 * Minimal seam so the retention decision can be tested without a database.
 * The production implementation below always reads from Prisma.
 */
export type FinancialHistoryLookup = {
  findOrder(args: Prisma.OrderFindFirstArgs): Promise<IdRow>
  findPayment(args: Prisma.PaymentFindFirstArgs): Promise<IdRow>
  findPaymentLog(args: Prisma.PaymentLogFindFirstArgs): Promise<IdRow>
}

export type FinancialHistoryTarget = {
  id: string
  email: string
}

export function createFinancialHistoryLookup(): FinancialHistoryLookup {
  return {
    findOrder: (args) => prisma.order.findFirst(args),
    findPayment: (args) => prisma.payment.findFirst(args),
    findPaymentLog: (args) => prisma.paymentLog.findFirst(args),
  }
}

/**
 * Any order counts, whatever its status or total. A $0 order from a 100 %
 * coupon is still a purchase and must keep its user link. Guest orders are
 * matched by the email that Stripe collected, and legacy rows are matched
 * through the enrollment attached to their items.
 */
export function financialHistoryQueries(target: FinancialHistoryTarget) {
  const order: Prisma.OrderFindFirstArgs = {
    where: {
      OR: [
        { userId: target.id },
        { guestEmail: { equals: target.email, mode: 'insensitive' } },
        { items: { some: { enrollment: { is: { userId: target.id } } } } },
      ],
    },
    select: { id: true },
  }

  const payment: Prisma.PaymentFindFirstArgs = {
    where: { userId: target.id },
    select: { id: true },
  }

  const paymentLog: Prisma.PaymentLogFindFirstArgs = {
    where: {
      OR: [{ fromUserId: target.id }, { toUserId: target.id }],
    },
    select: { id: true },
  }

  return { order, payment, paymentLog }
}

/**
 * True when physically deleting the user would destroy or unlink financial
 * history. Fails closed: any database error bubbles up and prevents deletion.
 */
export async function hasUserFinancialHistory(
  target: FinancialHistoryTarget,
  lookup: FinancialHistoryLookup = createFinancialHistoryLookup()
): Promise<boolean> {
  const queries = financialHistoryQueries(target)
  const [order, payment, paymentLog] = await Promise.all([
    lookup.findOrder(queries.order),
    lookup.findPayment(queries.payment),
    lookup.findPaymentLog(queries.paymentLog),
  ])

  return Boolean(order || payment || paymentLog)
}

/**
 * Emails on this page that appear on a guest checkout order. Used by the
 * admin lists so the UI does not offer a hard delete the API will reject.
 */
export async function findGuestPurchaseEmails(emails: string[]): Promise<Set<string>> {
  const unique = Array.from(
    new Set(emails.map((email) => email.trim().toLowerCase()).filter(Boolean))
  )
  if (unique.length === 0) return new Set()

  const rows = await prisma.order.findMany({
    where: {
      OR: unique.map((email) => ({
        guestEmail: { equals: email, mode: 'insensitive' as const },
      })),
    },
    select: { guestEmail: true },
  })

  return new Set(
    rows
      .map((row) => row.guestEmail?.trim().toLowerCase())
      .filter((email): email is string => Boolean(email))
  )
}
