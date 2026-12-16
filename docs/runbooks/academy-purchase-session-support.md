# Soporte · compra de membresía con wallet sin cuenta

Cómo diagnosticar a un cliente que intenta comprar un curso/membresía y ve:

> “No se pudo vincular tu sesión. Intenta firmar de nuevo.”

Ese texto vive en `components/academy/PublicCourseDetail.tsx`, dentro de `handleEnroll()`.
Desde el fix de diciembre 2026 el estado ya no es un callejón sin salida: la página muestra
un panel con la causa, “Entrar con otra cuenta”, “Escribir a soporte” y el enlace a
`/registro`.

---

## 1. Qué significa el error

El flujo de compra exige **dos cosas distintas**:

1. **Wallet conectada + SIWE firmado** → cookie `motus_session`.
2. **Un `User` de MotusDAO detrás de esa wallet** (`userId` en la sesión).

El error aparece cuando (1) existe pero (2) no. Firmar otra vez **no lo arregla**, porque
la wallet firmada no está vinculada a ninguna cuenta.

| Sesión | Significado | Salida |
|--------|-------------|--------|
| `authenticated: false` | El navegador no guardó la cookie (modo privado, cookies bloqueadas, Safari/ITP) | Activar cookies y volver a firmar |
| `authenticated: true`, `userId: null` | La wallet firmada **no está vinculada** a una cuenta | Entrar con la wallet/método original, vincular la wallet desde Perfil o registrarse |
| `authenticated: true`, `userId` | Sesión completa | La compra continúa a Stripe |

Causas típicas del caso `userId: null`:

- El cliente se registró con **Human/correo** y ahora firma con **Thirdweb** (o al revés).
  En iOS Safari el modal abre Thirdweb primero; Thirdweb crea/usa **otra EOA**.
- Se registró con Google y ahora entra con email (u otra red social): Human puede derivar
  otra wallet por método de acceso.
- Usa una wallet distinta a la del registro (MetaMask vs wallet embebida).
- La cuenta quedó **soft-deleted** (`deletedAt` no nulo): la wallet sigue ocupada, pero el
  login no la encuentra (`findUserForSignerAddress` filtra `deletedAt: null`).
- La cuenta se creó antes del retiro de Privy y su wallet ya no es accesible.

---

## 2. Diagnóstico (5 minutos)

Pide al cliente: **wallet (0x…), correo del registro y navegador/dispositivo**.
Luego:

1. **Admin → `/admin/usuarios`**: busca por correo o por `0x…`.
   - Si aparece: revisa `eoaAddress`, rol y si está oculto/eliminado.
   - Si está soft-deleted: el detalle del usuario permite restaurarlo (`RotateCcw`).
2. **Perfil del cliente**: si entra con la wallet correcta, `/perfil` → **Wallets vinculadas**
   lista todas las EOAs y marca la sesión actual. Si la wallet nueva no está, hay que
   vincularla con la wallet original (step-up SIWE).
3. **Consola del navegador** (si tienes acceso):
   `await fetch('/api/auth/me', { credentials: 'include' }).then(r => r.json())`
   - `401` → problema de cookie.
   - `{ authenticated: true, userId: null }` → wallet sin cuenta.
4. **Base de datos** (lectura):
   ```sql
   select id, email, role, eoa_address, deleted_at
   from "User" where lower(eoa_address) = lower('<0x…>');
   select address, "isPrimary" from "LinkedWallet"
   where lower(address) = lower('<0x…>');
   ```

---

## 3. Guion para responder al cliente

**Caso A — ya tiene cuenta (lo más común):**

> Tu wallet quedó verificada, pero no está vinculada a tu cuenta de MotusDAO. Entra con
> **la misma wallet o el mismo método con el que te registraste** (por ejemplo, Human con tu
> correo, o tu wallet externa) y vuelve a intentar. Si te registraste con Human y estás en
> iPhone/Safari, usa «Probar con Human» en el modal, o entra desde una computadora.
>
> Si ya estás dentro con tu cuenta original, puedes vincular esta wallet nueva en
> **Perfil → Wallets vinculadas** y después comprar desde la sesión que quieras.

**Caso B — no tiene cuenta:**

> Crea tu cuenta en https://app.motusdao.org/registro con esa misma wallet y vuelve a
> abrir el curso. El registro toma unos minutos y no cuesta nada.

**Caso C — cuenta eliminada / dos cuentas:**

> Ya identificamos tu cuenta, pero está marcada como eliminada / hay dos cuentas con tu
> correo. La restauramos/unificamos desde administración y te avisamos para que vuelvas a
> entrar. No crees otra cuenta mientras tanto.

Si la compra ya se cobró en Stripe y el acceso no se activó, no pedir que vuelva a pagar:
revisar `Order`/`Enrollment` y abrir el curso con `?checkout=success&session_id=…`, que
dispara `POST /api/stripe/confirm-checkout`.

---

## 4. Dónde ver quién pagó (admin)

- **Dashboard `/admin`** → tarjeta **Pagos de Academia**: personas que pagaron, compras/accesos,
  ingresos por moneda y botón **Ver quién pagó**.
- **`/admin/pagos`** (menú **Pagos Academia**) → listado con búsqueda por nombre, correo, wallet,
  curso o suscripción; filtros por estado y curso; monto, fecha, vence, Stripe/orden y progreso.
  Estados: **Activa**, **Vencida**, **Pagado sin acceso** (cobro sin inscripción o membresía
  mensual sin `accessExpiresAt`).
- Los comps de QA/admin aparecen con **Sin cobro (QA/admin)** y no cuentan como “personas que
  pagaron”.
- La fuente es `loadAcademyPaymentData()` (`lib/admin/academy-payments-server.ts`), compartida por
  la página y el KPI del dashboard para que ambos números coincidan.

**Límite importante:** un intento de compra con wallet **sin cuenta** no crea `User`,
`Enrollment` ni `Order`; no hay fila que buscar. Desde este cambio, `POST /api/auth/verify`
registra en logs de Vercel:

```text
[auth/verify] signer has no Hub account { address: '0x…', authProvider: 'waap' | 'thirdweb' }
```

Para casos anteriores al deploy no hay rastro retroactivo: pide al cliente **nombre y correo**
(o el `0x…` si lo tiene) y cruza con `/admin/usuarios`.

---

## 5. Qué cambió en el código (2026-12-11)

- `lib/auth/hub-session.ts`: `resolveEnrollSessionGate()` y `ENROLL_SESSION_COPY` distinguen
  `missing` (sin cookie) de `unlinked` (cookie sin usuario).
- `components/academy/PublicCourseDetail.tsx`:
  - `loadEnrollment()` detecta la sesión verificada sin `userId` **antes** de que el cliente
    haga clic en comprar y muestra el panel explicativo.
  - `handleEnroll()` ya no responde “intenta firmar de nuevo” cuando la wallet no tiene
    cuenta; ofrece “Entrar con otra cuenta”, soporte y `/registro`.
  - `handleSwitchAccount()` limpia la cookie Hub, desconecta la wallet y abre el modal de
    login para elegir Human/Thirdweb.
- `lib/auth/hub-session.test.ts`: cubre `ready` / `unlinked` / `missing` y el copy.
- `app/api/auth/verify/route.ts`: log de wallet verificada sin cuenta (solo address + provider).
- `lib/admin/academy-payments.ts` + `academy-payments-server.ts`: fusión de inscripciones y
  órdenes pagadas, estados de acceso, resumen por moneda y loader compartido.
- `app/api/admin/academy/payments/route.ts`, `app/admin/pagos/page.tsx` y el KPI del dashboard:
  vista de compradores con búsqueda, filtros y paginación.
- `lib/admin/academy-payments.test.ts`: 8 casos, incluido “cobro sin inscripción” y “comp no es
  comprador”.

**Pendiente de producto (no en este fix):** vincular una wallet nueva a una cuenta existente
sin haber entrado antes con la original (p. ej. verificación por correo). Hoy requiere
step-up con la wallet original o soporte.

---

## 6. Verificación

```bash
npx tsc --noEmit
npx tsx --test lib/auth/hub-session.test.ts lib/admin/academy-payments.test.ts
npm run lint && npm test && npm run build
```
