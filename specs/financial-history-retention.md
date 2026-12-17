# Retención de historial financiero — Spec

> Status: **Implementado en working tree; migración pendiente de aplicar en la base** ·
> Owner: product + eng · Slice: 1 día
>
> Propósito: que un borrado físico de usuario nunca destruya pedidos, pagos ni su
> trazabilidad. Los cambios están en `app/api/admin/users/[userId]/route.ts`,
> `app/api/admin/psm/[psmId]/route.ts`, `scripts/reset-onboarding-dev.ts`,
> `lib/admin/user-financial-history.ts`, `prisma/schema.prisma` y la migración
> `20261217093000_financial_history_retention`.

---

## 1. Scope

- El `DELETE ...?mode=hard` del admin se rechaza con `409 FINANCIAL_HISTORY` cuando la
  cuenta tiene cualquier pedido, pago o `PaymentLog` (como emisor o receptor).
- Cuenta también cualquier pedido de invitado con el correo de la cuenta, incluso si
  su monto es $0 o su estado no es `paid`.
- El `soft delete` sigue disponible y no cambia.
- La UI de Usuarios y PSM oculta la opción Hard y explica el motivo cuando la cuenta
  tiene historial financiero.

## 2. Non-goals

- No se borran, limpian ni migran filas existentes.
- No se implementa recuperación de registros ya eliminados por cascadas anteriores.
- No se cambia el borrado físico de cuentas sin historial financiero.
- No se amplía el bloqueo a historial clínico en este slice; queda señalado como
  riesgo aparte.

## 3. Context / anchors

- `prisma/schema.prisma` — relaciones financieras de `Order`, `OrderItem`, `Payment`
  y `PaymentLog`.
- `lib/admin/user-financial-history.ts` — decisión de retención y consultas.
- `app/api/admin/users/[userId]/route.ts` y `app/api/admin/psm/[psmId]/route.ts`.
- `scripts/reset-onboarding-dev.ts` — el helper `--hard` también queda bloqueado.
- `app/api/admin/users/route.ts` y `app/api/admin/psm/route.ts` — bandera para la UI.
- `app/admin/usuarios/page.tsx` y `app/admin/psm/page.tsx` — modal de eliminación.

## 4. Acceptance criteria

1. **Given** una cuenta con un pedido de $0, **when** un admin pide `mode=hard`,
   **then** la API responde 409 `FINANCIAL_HISTORY` y el pedido sigue existiendo.
2. **Given** una cuenta con un pago o un `PaymentLog` como emisor/receptor, **when**
   se pide `mode=hard`, **then** se rechaza igual.
3. **Given** una cuenta sin ningún registro financiero, **when** se pide `mode=hard`,
   **then** el borrado físico sigue permitido.
4. **Given** una cuenta con historial, **when** se pide `mode=soft`, **then** se
   oculta y se puede restaurar como antes.
5. **Given** la base con las constraints aplicadas, **when** se intenta borrar un
   usuario con historial por fuera de la API, **then** la llave foránea lo impide.
6. **Given** una cuenta con historial, **when** se abre el modal de eliminación en
   el admin, **then** no se ofrece la opción Hard.

## 5. Data / schema changes

- `Order.user`, `Payment.user`, `PaymentLog.fromUser`, `PaymentLog.toUser`:
  `Cascade` → `Restrict`.
- `Payment.order`, `OrderItem.order`: `Cascade` → `Restrict`.
- Migración: `prisma/migrations/20261217093000_financial_history_retention/migration.sql`.
  Solo cambia constraints; no toca filas. Rollback anotado en el archivo (volver a
  `Cascade`/`SetNull` solo si se acepta el riesgo).
- Orden de despliegue: primero el guard de la API, después la migración.
- Seed impact: ninguno.

## 6. QA

- [x] `npm run lint` sin errores (26 warnings preexistentes).
- [x] `npx tsc --noEmit`.
- [x] `npm test` — 336 pruebas, incluidas las nuevas de retención.
- [x] `npm run build`.
- [x] `npx prisma validate` y `npx prisma generate`.
- [ ] Migración aplicada y verificada en la base de destino.
