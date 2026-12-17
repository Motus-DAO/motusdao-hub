# Soporte · compra de Academia con sesión sin `User`

**Vigente desde 2026-12-16.** El panel inline de “wallet no vinculada” y el alta
manual en la ficha del curso fueron reemplazados por el flujo de autenticación
global. Cuando SIWE termina sin un `User`, se abre el `AccountSetupDialog`
(`components/auth/AccountSetupDialog.tsx`) antes de dejar avanzar la compra.

La creación requiere confirmar código de correo y consentimiento; al terminar,
el backend crea el `User` mínimo, `Profile`, `LinkedWallet` primaria y
`ConsentRecord`, y la sesión se reemite con `userId`. El flujo que originó el
login (por ejemplo checkout) continúa sin volver a pulsar el botón.

## 1. Qué significa el estado

| Sesión | Significado | Salida |
|--------|-------------|--------|
| `authenticated: false` | El navegador no guardó la cookie (modo privado, cookies bloqueadas, Safari/ITP) | Activar cookies y volver a firmar |
| `authenticated: true`, `userId: null` | Wallet verificada; falta completar la cuenta mínima | `AccountSetupDialog` global |
| `authenticated: true`, `userId` | Sesión completa | La compra continúa a Stripe |

Si una wallet existente no aparece al iniciar sesión, revisar si es una EOA
realmente vinculada. Google/GitHub con el mismo email pueden devolver la misma
wallet de WaaP y, por tanto, la misma cuenta del Hub. Una EOA distinta sin
`LinkedWallet` sí activa el alta mínima. Los conflictos no se resuelven por
coincidencia de correo: `EMAIL_IN_USE` ofrece una vinculación segura confirmada
con un código enviado al correo de la cuenta; `WALLET_IN_USE`,
`IDENTITY_CONFLICT` y `SOFT_DELETED` no se vinculan automáticamente.

Causas típicas de que el alta no termine:

- El correo ya pertenece a otra cuenta (`EMAIL_IN_USE`): si es tuya, usar
  “Vincular a la cuenta existente” y confirmar el código enviado a ese correo;
  también se puede usar otro correo o el método original de la cuenta.
- La cuenta está soft-deleted (`SOFT_DELETED`): restaurar desde administración.
- El navegador bloquea cookies o la sesión se pierde: no puede completar el
  código ni crear la cuenta.
- La wallet pertenece a una cuenta con otro correo, o email y wallet apuntan a
  usuarios distintos (`WALLET_IN_USE` / `IDENTITY_CONFLICT`).

## 2. Diagnóstico (5 minutos)

Pide al cliente: **wallet (0x…), correo y navegador/dispositivo**. Luego:

1. **Admin → `/admin/usuarios`**: busca por correo o por `0x…`.
   - Si aparece: revisa `eoaAddress`, rol y si está oculto/eliminado.
   - Si está soft-deleted: restaurarlo.
2. **Perfil del cliente**: `/perfil` → **Wallets vinculadas** lista las EOAs y
   marca la sesión actual. La wallet tiene que figurar allí para iniciar sesión.
3. **Consola del navegador**:
   `await fetch('/api/auth/me', { credentials: 'include' }).then(r => r.json())`
   - `401` → problema de cookie.
   - `{ authenticated: true, userId: null }` → el diálogo de alta debe estar activo.
   - `{ authenticated: true, userId: '…' }` → sesión completa.
4. **Base de datos** (lectura):
   ```sql
   select id, email, role, eoa_address, deleted_at
   from "User" where lower(eoa_address) = lower('<0x…>');
   select address, "isPrimary" from "LinkedWallet"
   where lower(address) = lower('<0x…>');
   ```

## 3. Guion para responder al cliente

**Caso A — ya tiene cuenta con otra wallet:**

> El correo ya está asociado a una cuenta. Entra con la misma wallet o método
> original y, desde **Perfil → Wallets vinculadas**, agrega la wallet nueva. No
> se vinculó automáticamente por el correo por seguridad.

**Caso B — es una cuenta nueva:**

> Al iniciar sesión se abrirá un paso para confirmar tu correo y aceptar los
> términos. Eso crea tu cuenta mínima y te devuelve a la compra; no necesitas
> llenar formulario clínico, MNS ni registro profesional para comprar un curso.

**Caso C — cuenta eliminada / dos cuentas:**

> Ya identificamos tu cuenta, pero está marcada como eliminada / hay dos cuentas
> con tu correo. La restauramos/unificamos desde administración y te avisamos
> para que vuelvas a entrar. No crees otra cuenta mientras tanto.

Si la compra ya se cobró en Stripe y el acceso no se activó, no pedir que vuelva
a pagar: revisar `Order`/`Enrollment` y abrir el curso con
`?checkout=success&session_id=…`, que dispara `POST /api/stripe/confirm-checkout`.

Los cupones del 100% también son compras válidas: Stripe completa esas sesiones
con `payment_status=no_payment_required` y `amount_total=0`. El backend las acepta
solo si la sesión está `complete`; el webhook/`confirm-checkout` marca el pedido
como `paid`, registra un pago de `0` y crea la inscripción, sin convertir el curso
en gratuito ni pedir un segundo cobro.

### Probar con un cupón del 100% (local y producción)

Stripe separa los cupones y promotion codes por modo: un código creado en
**Test** no existe en **Live** y Checkout lo marca como inválido. Local usa la
llave `sk_test_`; Vercel Production usa la llave live. Además, Checkout acepta
el **promotion code** de cliente, no el ID interno del cupón.

Para crear un código desechable desde el Hub:

```bash
# Local / Stripe Test
npx tsx --env-file=.env.local scripts/create-academy-test-coupon.ts

# Producción / Stripe Live (la llave live debe estar en un env temporal)
npx tsx --env-file=.env.production.local scripts/create-academy-test-coupon.ts --confirm-live
```

El helper crea un cupón de 100% (`duration: once`) y un promotion code de un
solo uso que vence en 24 horas. No imprime ni guarda llaves. No pegues la llave
live en el chat ni en el repositorio; borra el archivo temporal después de usarlo
y elimina el cupón/código en Stripe al terminar la prueba.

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

**Cambio Guest Checkout (2026-12-16):** las compras nuevas pueden existir como
`Order` pagado con `userId = null` y `guestEmail`, antes de crear `User` o
`Enrollment`. Esas filas aparecen en `/admin/pagos` como “Compra de invitado sin
cuenta todavía” / “Pagado sin acceso” hasta que el comprador abre el enlace de
`/academia/activar`. El `User` se crea al reclamar; si el correo ya pertenece a una
cuenta, no se fusiona ni se vincula la wallet automáticamente. Para compras previas
al deploy sigue aplicando el límite histórico: sin `User`, `Enrollment` ni `Order`
no hay fila que buscar. `POST /api/auth/verify` sigue registrando en logs de Vercel:

```text
[auth/verify] signer has no Hub account { address: '0x…', authProvider: 'waap' | 'thirdweb' }
```

Para casos anteriores al deploy no hay rastro retroactivo: pide al cliente **nombre y correo**
(o el `0x…` si lo tiene) y cruza con `/admin/usuarios`.

---

## 5. Cómo funciona ahora (2026-12-16)

- `lib/auth/use-siwe-session.ts`: `signIn()` waits for the shared account setup when
  SIWE authenticates a wallet without `User`; `ensureAccount()` opens the same dialog
  for pre-existing unlinked sessions. The global UI is held in its loading state until
  setup finishes.
- `components/auth/AccountSetupDialog.tsx` + `AccountSetupForm.tsx`: one dialog for the
  whole Hub (also used by Academy), mounted once by `SiweSessionProvider`. No page
  renders a registration form or an unlinked-account panel.
- `lib/auth/account-setup.ts`: canonical minimal-account implementation. It verifies
  the provider email (Thirdweb server evidence) or the email code, checks email +
  any `LinkedWallet` address, and transacts `User` + `Profile` + primary
  `LinkedWallet` + `ConsentRecord` (`source: account_setup`). Linking an existing
  account requires a fresh link code and only adds a `LinkedWallet`; existing rows,
  roles, wallets and purchases are never modified by the setup.
- `/api/auth/academy-account` and `/challenge` remain as compatibility endpoints, now
  backed by the shared module. This keeps both domains and the existing rewrites
  working. The legacy `lib/auth/academy-account.ts` is only an alias facade.
- `lib/auth/hub-session.ts`: `resolveSignedSessionAction()` encodes the post-SIWE
  outcome (`ready` / `complete_account` / `missing_session`).
- `lib/wallet/waap-session-cache.ts` + `WaaPProvider`: cached WaaP emails are restored
  only for the same wallet address, so an old wallet's email cannot prefill a new
  account.
- Checkout, lesson enrollment and other `signIn()` callers resume automatically after
  account setup; UI forms were removed from `PublicCourseDetail`, Mis cursos and the
  Academy profile fallback.
- The Admin **Pagos Academia** view and its payment/access reconciliation remain as
  documented in section 4.

## 6. Verificación recomendada

```bash
npx tsc --noEmit
npx eslint lib/auth/account-setup.ts lib/auth/provider-identity.ts lib/auth/use-siwe-session.ts components/auth/AccountSetupDialog.tsx components/auth/AccountSetupForm.tsx
npx tsx --test lib/auth/account-setup.test.ts lib/auth/provider-identity.test.ts lib/auth/linked-wallets.test.ts lib/auth/hub-session.test.ts lib/auth/academy-account.test.ts lib/wallet/waap-session-cache.test.ts lib/academy/stripe-session.test.ts
```

No full suite or production build is required for the local review.
