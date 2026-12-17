import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  financialHistoryQueries,
  hasUserFinancialHistory,
  type FinancialHistoryLookup,
} from './user-financial-history'

const TARGET = { id: 'user_1', email: 'Ana@Example.com' }

function lookupWith(overrides: Partial<FinancialHistoryLookup> = {}): FinancialHistoryLookup {
  return {
    findOrder: async () => null,
    findPayment: async () => null,
    findPaymentLog: async () => null,
    ...overrides,
  }
}

describe('user financial history retention', () => {
  it('allows a hard delete when the user has no financial records', async () => {
    assert.equal(await hasUserFinancialHistory(TARGET, lookupWith()), false)
  })

  it('blocks a hard delete when the user has any order', async () => {
    const lookup = lookupWith({ findOrder: async () => ({ id: 'order_1' }) })
    assert.equal(await hasUserFinancialHistory(TARGET, lookup), true)
  })

  it('blocks a hard delete when the user has any payment', async () => {
    const lookup = lookupWith({ findPayment: async () => ({ id: 'payment_1' }) })
    assert.equal(await hasUserFinancialHistory(TARGET, lookup), true)
  })

  it('blocks a hard delete when the user appears on either side of a payment log', async () => {
    const lookup = lookupWith({ findPaymentLog: async () => ({ id: 'log_1' }) })
    assert.equal(await hasUserFinancialHistory(TARGET, lookup), true)

    const queries = financialHistoryQueries(TARGET)
    assert.deepEqual(queries.paymentLog.where, {
      OR: [{ fromUserId: TARGET.id }, { toUserId: TARGET.id }],
    })
  })

  it('matches every order state and amount, including a $0 purchase', () => {
    const { order } = financialHistoryQueries(TARGET)
    assert.deepEqual(order.where, {
      OR: [
        { userId: TARGET.id },
        { guestEmail: { equals: TARGET.email, mode: 'insensitive' } },
        { items: { some: { enrollment: { is: { userId: TARGET.id } } } } },
      ],
    })
    assert.equal('status' in (order.where ?? {}), false)
    assert.equal('totalAmount' in (order.where ?? {}), false)
  })
})
