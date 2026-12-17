import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  academyAccountUpdateSchema,
  buildAcademyAccountPayload,
  getAcademyDisplayName,
  isValidAcademyAvatarStoragePath,
  splitAcademyDisplayName,
} from './account'

describe('Academy account personal data', () => {
  it('maps a full display name to Profile fields without losing the full name', () => {
    assert.deepEqual(splitAcademyDisplayName('  Ana María García  '), {
      nombre: 'Ana María',
      apellido: 'García',
    })
    assert.deepEqual(splitAcademyDisplayName('Anónimo'), { nombre: 'Anónimo', apellido: '' })
    assert.deepEqual(
      splitAcademyDisplayName('Ana María de la Cruz', {
        nombre: 'Ana María',
        apellido: 'de la Cruz',
      }),
      { nombre: 'Ana María', apellido: 'de la Cruz' }
    )
    assert.deepEqual(
      splitAcademyDisplayName('Ana de la Cruz', {
        nombre: 'Ana',
        apellido: 'de la Cruz',
      }),
      { nombre: 'Ana', apellido: 'de la Cruz' }
    )
    assert.equal(getAcademyDisplayName({ nombre: 'Ana María', apellido: 'García' }), 'Ana María García')
    assert.equal(getAcademyDisplayName(null), null)
  })

  it('rejects identity, email, role, wallet, or other profile fields in updates', () => {
    assert.deepEqual(academyAccountUpdateSchema.parse({ name: '  Ana García  ' }), {
      name: 'Ana García',
    })

    for (const body of [
      { name: 'Ana', userId: 'another-user' },
      { name: 'Ana', email: 'other@example.com' },
      { name: 'Ana', role: 'admin' },
      { name: 'Ana', eoaAddress: '0x1111111111111111111111111111111111111111' },
      { name: 'Ana', telefono: '5550000000' },
      { name: 'Ana', fechaNacimiento: '2000-01-01' },
      { name: 'Ana', avatarStoragePath: '0xabc/avatar.webp' },
      {},
      { name: '   ' },
    ]) {
      assert.throws(() => academyAccountUpdateSchema.parse(body))
    }
  })

  it('accepts only avatar storage paths owned by the account wallet', () => {
    const owner = '0x1111111111111111111111111111111111111111'
    const other = '0x2222222222222222222222222222222222222222'

    assert.equal(isValidAcademyAvatarStoragePath(`${owner}/avatar.webp`, owner), true)
    assert.equal(isValidAcademyAvatarStoragePath(`${owner.toLowerCase()}/avatar.png`, owner), true)
    assert.equal(isValidAcademyAvatarStoragePath(`${other}/avatar.webp`, owner), false)
    assert.equal(isValidAcademyAvatarStoragePath(`${owner}/documento.pdf`, owner), false)
    assert.equal(isValidAcademyAvatarStoragePath(`${owner}/../avatar.webp`, owner), false)
  })

  it('returns connected wallets plus only safe account and purchase fields', () => {
    const order = {
      id: 'order_1',
      status: 'paid',
      currency: 'USD',
      totalAmount: '15.00',
      createdAt: new Date('2026-12-16T12:00:00.000Z'),
      items: [
        {
          description: 'Escucha clínica y patrones relacionales',
          quantity: 1,
          totalAmount: '15.00',
          currency: 'USD',
        },
      ],
      payments: [{ provider: 'stripe', status: 'confirmed' }],
    }
    const wallets = [
      {
        id: 'wallet_primary',
        address: '0x1111111111111111111111111111111111111111',
        label: null,
        isPrimary: true,
      },
      {
        id: 'wallet_work',
        address: '0x2222222222222222222222222222222222222222',
        label: 'Trabajo',
        isPrimary: false,
      },
    ]

    const payload = buildAcademyAccountPayload({
      email: 'student@example.com',
      profile: {
        nombre: 'Ana',
        apellido: 'García',
        avatarUrl: 'https://example.com/avatar.webp',
      },
      orders: [order],
      wallets,
      sessionEoa: wallets[0].address,
    })

    assert.deepEqual(payload, {
      account: {
        email: 'student@example.com',
        name: 'Ana García',
        avatarUrl: 'https://example.com/avatar.webp',
      },
      wallets,
      sessionEoa: wallets[0].address,
      purchases: [
        {
          orderId: 'order_1',
          status: 'paid',
          createdAt: '2026-12-16T12:00:00.000Z',
          total: '15.00',
          currency: 'USD',
          items: [
            {
              description: 'Escucha clínica y patrones relacionales',
              quantity: 1,
              total: '15.00',
              currency: 'USD',
            },
          ],
          paymentProvider: 'stripe',
          receiptAvailable: true,
        },
      ],
    })

    const serialized = JSON.stringify(payload).toLowerCase()
    for (const forbidden of [
      'motusname',
      'mns',
      'patient',
      'psm',
      'clinical',
      'telefono',
      'fechanacimiento',
      'authprovider',
      'registrationcompleted',
      'isplatformadmin',
    ]) {
      assert.equal(serialized.includes(forbidden), false, `${forbidden} must not leak`)
    }
  })
})
