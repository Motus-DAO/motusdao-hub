# Psicólogo en MotusDAO Hub — flujo actual y puntos de registro

> **Estado:** snapshot del código al **2026-12-11**. Describe lo que hace el Hub hoy, no el flujo ideal.
> El estado de producto vive en [STATUS](../specs/STATUS.md); las decisiones de identidad, en
> [identity-waap-thirdweb-siwe-multilink](../specs/identity-waap-thirdweb-siwe-multilink.md) y
> [funnel-open-market-tofu](../specs/funnel-open-market-tofu.md).

## 1. La respuesta corta

**El registro no es obligatorio para entrar ni para explorar.** Se puede conectar una wallet y firmar
SIWE sin tener cuenta. El registro es obligatorio **en la primera acción que necesita un `userId`**:
comprar/inscribirse a un curso, reservar terapia, usar Psychat, créditos, perfil, pagos o aparecer como
PSM en el directorio.

Hoy **el único lugar que crea un `User` es `/registro`**. No hay redirección global: la home dice
explícitamente que el registro es opcional y solo se pide para agendar terapia. La compra de curso
moría en un error genérico; desde el fix del 2026-12-11 muestra un panel con enlace a `/registro`.

Para un psicólogo hay **tres rutas** que no son la misma:

| Ruta | Qué quiere | ¿Necesita registro? | ¿Necesita verificación PSM? |
|------|------------|---------------------|------------------------------|
| **A. Comprador** | Comprar un curso o membresía | **Sí**, al comprar (`userId`) | No |
| **B. Profesional** | Aparecer en `/psicoterapia` y recibir pacientes | **Sí**, como `role=psm` | **Sí** (aprobación admin) |
| **C. Paciente** | Reservar terapia para sí mismo | **Sí**, `registrationCompleted` | No, pero el rol debe ser `usuario` |

Un psicólogo que se registra como **PSM puede comprar cursos** (la compra solo exige `userId`), pero
**no puede reservar terapia como paciente** con esa misma cuenta: la API de booking exige
`role === 'usuario'`.

---

## 2. Diagrama general

```text
                          VISITANTE (sin wallet, sin cuenta)
                                      |
        Home / Academia / Psicoterapia / perfil público PSM / blog
                                      |
                    ¿La acción es pública? ── sí ──> explorar, ver cursos, ver PSM
                                      |
                                     no
                                      v
                    ┌─────────────────────────────────────┐
                    │ LOGIN MODAL                         │
                    │ Safari iOS → Thirdweb               │
                    │ Desktop    → Human (WaaP)           │
                    │ Fallback   → el otro proveedor      │
                    └─────────────────────────────────────┘
                                      |
                          wallet conectada + SIWE firmado
                                      |
                                      v
                    cookie motus_session + GET /api/auth/me
                                      |
                 ┌────────────────────┴────────────────────┐
                 |                                         |
        ¿Existe User para la wallet?               SÍ: userId
                 |                                         |
                NO                                         v
                 |                              ¿registrationCompleted?
                 |                                   |            |
                 |                                  no           sí
                 |                                   |            |
                 |                                   v            v
                 |                              /registro      ACCIÓN
                 |                            (wizard 6 pasos)
                 |
     ┌───────────┼────────────────┬──────────────────────┐
     |           |                |                      |
 comprar      reservar         Psychat                /perfil
 curso        terapia          (enviar)               (wallet, bitácora)
     |           |                |                      |
 panel +      redirect a       API 401;              mensaje "no
 /registro    /registro?       sin redirect           vinculada";
 (fix 12-11)  returnTo=...     (GAP)                  sin CTA (GAP)
```

---

## 3. Ruta A — psicólogo compra un curso o membresía

1. Llega a `/academia` o `/academia/<slug>` (público, sin wallet).
2. Ve el precio y el CTA:
   - sin wallet → **“Iniciar sesión para comprar”**;
   - wallet sin SIWE → **“Firmar para comprar”**;
   - sesión lista → **“Activar membresía”**.
3. Login modal + SIWE → cookie `motus_session`.
4. `GET /api/auth/me`:
   - `{ authenticated: true, userId: null }` → **wallet verificada sin cuenta**.
   - Desde el flujo unificado de auth: `AccountSetupDialog` global confirma correo y
     consentimiento, crea `User` mínimo + `Profile` + `LinkedWallet` primaria y la
     acción original continúa. Un conflicto de identidad se muestra en el diálogo.
5. `/registro` (wizard de 6 pasos; requerido para onboarding profesional, no para
   comprar un curso):
   - **0. Cuenta WaaP** — email + wallet + términos/privacidad + SIWE.
   - **1. Celo & dominio** — MNS; **opcional**, se puede saltar.
   - **2. Rol** — `usuario` o `psm`.
   - **3. Perfil** — personal (`usuario`) o profesional (`psm`).
   - **4. Revisión** → `POST /api/onboarding/user` o `POST /api/onboarding/psm`.
     **Aquí se crea el `User`** con `registrationCompleted: true`.
   - **5. Listo**.
6. Vuelve al curso y compra:
   - `POST /api/stripe/checkout-session` → requiere sesión + `userId` + `requireSelfOrAdmin`.
   - Stripe Checkout.
7. Pago → `POST /api/stripe/confirm-checkout` o webhook →
   `fulfillStripeCourseCheckout()` → `Order.status=paid`, `Payment`, `Enrollment.purchasedAt`.
8. Acceso al curso (`Enrollment.paid`).

**Punto exacto donde se pide el registro:** al pulsar comprar, cuando `/api/auth/me` no devuelve
`userId`. **No** se pide al entrar a la página ni al conectar la wallet. La compra **no** exige
`registrationCompleted` ni verificación PSM: solo un `User`.

**Por qué se atoró el cliente:** hizo login/SIWE, pero su wallet no tenía `User`. La compra exige
`userId`; antes el flujo respondía “No se pudo vincular tu sesión. Intenta firmar de nuevo” y no lo
mandaba a registrar. Por eso no hay fila suya en la base: nunca se creó el `User`.

---

## 4. Ruta B — psicólogo quiere ser PSM (directorio)

1. Entrada actual:
   - `/registro` directo;
   - enlace **“Ingreso profesional directo”** dentro de Praxis (`/academia/03-praxis`);
   - no hay un CTA claro “Soy psicólogo” en `/psicoterapia` (gap de funnel).
2. Mismo wizard de 6 pasos, con **Rol = PSM**.
3. Paso 3 **Profesional**: datos personales, cédula, formación, especialidades, documentos
   (cédula/título), consentimientos, disponibilidad, etc. Los blockers vienen de
   `isPsmIntakeComplete()`.
4. `POST /api/onboarding/psm`:
   - crea/actualiza `User` con `role=psm`, `registrationCompleted=true`,
     `onboardingStatus=pending_verification`;
   - crea `PSMProfile` con `verificationStatus=pending`.
5. **Aprobación admin** en `/admin/psm` → `PATCH /api/admin/psm/[psmId]` con
   `action=approve` (`lib/psm-verification.ts`):
   - `User.onboardingStatus=active`;
   - `PSMProfile.verificationStatus=approved`, `isAcceptingPatients=true`.
6. **Visibilidad pública** (`lib/psm/marketplace-visibility.ts`) exige:
   - cuenta no eliminada;
   - `registrationCompleted`;
   - `onboardingStatus=active`;
   - `verificationStatus=approved`;
   - `isAcceptingPatients`;
   - `slug`.
7. Configura disponibilidad (`/disponibilidad`) y recibe matches/reservas.

**Punto exacto donde se pide el registro:** en el paso 4 del wizard, al enviar el formulario
profesional. Antes de eso no existe `User`; si abandona en el paso 2 o 3, no queda registro.
La **verificación** es un segundo gate, separado del registro: se puede tener cuenta y comprar cursos
sin estar aprobado como PSM.

---

## 5. Ruta C — psicólogo como paciente (reserva)

`TherapistBookingCard.proceedBooking()`:

1. Sin wallet → login modal.
2. Wallet sin SIWE → firma.
3. `fetchRegistrationStatus({ email, eoaAddress, identity })`:
   - si `!registrationCompleted` → `/registro?returnTo=/psicoterapia/<slug>#agendar`;
4. `POST /api/psm/[slug]/book` exige:
   - sesión;
   - `User.role === 'usuario'`.

**Punto exacto:** al reservar, después de login/SIWE. Es el único flujo que **sí** redirige
automáticamente a `/registro` con `returnTo`.

> Un psicólogo con cuenta `role=psm` **no puede reservar** con esa cuenta. Necesita una cuenta
> `usuario` distinta (o un cambio de rol), lo cual es una fricción de producto no resuelta.

---

## 6. Tabla de gates

| Acción | Wallet + SIWE | `User` (`userId`) | `registrationCompleted` | Rol | Dónde se pide hoy |
|--------|:---:|:---:|:---:|:---:|---|
| Navegar home / academia / psicoterapia | No | No | No | — | — |
| Ver perfil público de PSM | No | No | No | — | — |
| **Comprar curso/membresía** | Sí | **Sí** | No | cualquiera | al pagar → `/registro` (fix) |
| Inscribirse a curso gratis | Sí | **Sí** | No | cualquiera | `/api/enrollments` |
| **Psychat (enviar mensaje)** | Sí | **Sí** | No | cualquiera | API 401; **sin redirect** (gap) |
| **Reservar terapia** | Sí | **Sí** | **Sí** | **usuario** | redirect automático a `/registro?returnTo` |
| Perfil / bitácora / pagos | Sí | **Sí** | No | cualquiera | mensaje de “no vinculada”; sin CTA (gap) |
| **Aparecer como PSM** | Sí | **Sí** | **Sí** | psm | `/registro` + aprobación admin |
| Founding waitlist | wallet + MNS + email | No | No | — | `/founding` |
| Admin | Sí | Sí | — | admin | `AdminAuthGate` |

---

## 7. Dónde se pide el registro: resumen

- **No hay gate global.** `OnboardingGuard` verifica el estado, pero por política TOFU **no fuerza**
  el wizard en `/academia`, `/perfil`, `/pagos`, `/psicoterapia`, etc.
- **`/registro` es el único lugar que crea el `User`.** Se llega por:
  - CTA de la home (“Completar ahora (opcional)”);
  - enlace “Ingreso profesional directo” en Praxis;
  - redirect de booking con `returnTo`;
  - panel nuevo de la página de curso (fix 2026-12-11);
  - URL directa.
- **Psychat no redirige**: una wallet sin cuenta recibe 401 al pedir crédito/consentimiento.
- **Perfil no redirige** (por diseño/test): muestra “no vinculada” y no ofrece crear cuenta.
- **El login modal no redirige** a registro: se puede firmar SIWE y quedar en una sesión sin `User`.

---

## 8. Fricciones del flujo actual (para la simplificación)

1. **Orden invertido:** el wizard pide wallet y MNS antes de preguntar “¿qué quieres hacer?”.
   Un psicólogo ve “Cuenta WaaP” y “Celo & dominio” antes de “Rol”.
2. **Nombre cripto:** “Cuenta WaaP”, “wallet”, “SIWE”, “CELO”, “.motus” no son lenguaje de psicólogo.
3. **MNS opcional pero visible:** ocupa un paso completo y compite con la compra.
4. **6 pasos para comprar un curso:** el comprador no necesita perfil clínico ni MNS.
5. **Sin CTA “Soy psicólogo” en `/psicoterapia`:** el camino profesional está escondido en Praxis.
6. **Rol rígido:** PSM no puede reservar terapia como paciente.
7. **Registro tardío:** el `User` se crea hasta el paso 4; abandonos anteriores no dejan rastro
   (esto explica que no haya registro del cliente).

---

## 9. Flujo simplificado propuesto (no implementado)

```text
Entrada
  |
  ¿Qué quieres hacer?
  ├─ Comprar un curso        → email → pago → cuenta creada con el pago
  ├─ Soy psicólogo/a         → email → datos profesionales → verificación
  └─ Buscar terapia          → email → intake → reserva
                                      |
                          wallet creada/viculada por detrás
                          (Thirdweb email; MNS después, opcional)
```

Reglas:

- **Email primero**, wallet invisible. Un correo = una cuenta.
- **Rol primero**, no paso 3.
- **MNS después** (opcional), nunca antes de comprar.
- **Compra con creación de cuenta inline** (email + Stripe) en vez de wizard de 6 pasos.
- **PSM:** onboarding profesional separado, con `returnTo` y sin MNS obligatorio.
- **Redirect global** cuando `authenticated && !userId` en rutas de alta intención
  (`/academia/<slug>`, `/psychat`, `/perfil`, `/pagos`), con `returnTo`.
- **Un solo método visible** (Thirdweb email) y Human oculto para cuentas existentes.

---

## 10. Archivos de referencia

- Login/sesión: `components/auth/MotusLoginModal.tsx`, `lib/auth/use-siwe-session.ts`,
  `lib/auth/client.ts`, `app/api/auth/verify/route.ts`.
- Wizard: `components/onboarding/OnboardingWizard.tsx`, `lib/onboarding-store.ts`,
  `components/onboarding/steps/StepConnect.tsx`, `StepBlockchain.tsx`, `StepPerfilPSM.tsx`.
- Compra: `components/academy/PublicCourseDetail.tsx`, `app/api/stripe/checkout-session/route.ts`,
  `lib/academy/stripe-fulfillment.ts`.
- PSM: `app/api/onboarding/psm/route.ts`, `app/api/admin/psm/[psmId]/route.ts`,
  `lib/psm-verification.ts`, `lib/psm/marketplace-visibility.ts`.
- Booking: `components/psicoterapia/TherapistBookingCard.tsx`,
  `app/api/psm/[slug]/book/route.ts`.
