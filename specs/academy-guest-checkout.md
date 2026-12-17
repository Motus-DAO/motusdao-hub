# Academia · Guest Checkout (compra antes de autenticar)

> **Actualización 2026-12-17:** las compras nuevas requieren login (Thirdweb: Google o correo) + SIWE antes de Stripe; el passkey se activa después del primer login en el dispositivo. El checkout de invitado y el claim se conservan para pedidos existentes y recuperación. El login con correo verificado por Thirdweb enlaza cuentas existentes sin un OTP adicional del Hub.

**Status:** Producción (2026-12-17) — migración versionada aplicada; QA manual con cupón TEST pendiente (flujo de invitado heredado)
**Surface:** Academia MotusDAO (`app.motusdao.org/academia`, `academia.motusdao.org/academia`)
**Anchors:** `app/api/stripe/checkout-session/route.ts`, `lib/academy/stripe-session.ts`, `lib/academy/stripe-fulfillment.ts`, `lib/academy/guest-checkout.ts`, `app/api/academy/guest-purchases/**`, `app/academia/activar/page.tsx`, `components/academy/PublicCourseDetail.tsx`, `components/academy/LessonPlayer.tsx`, `prisma/schema.prisma`

## 1. Flujo

1. El visitante explora el catálogo y pulsa **Comprar curso**. No se pide wallet, SIWE, OTP, registro ni perfil clínico.
2. `POST /api/stripe/checkout-session` acepta `{ courseId, currency }` sin `userId`. Precio, moneda, FX y estado del curso se calculan en el servidor con la misma lógica que las compras autenticadas.
3. Stripe Checkout pide correo, datos de pago y aceptación de términos de compra (`consent_collection.terms_of_service=required` + enlace legal). Los cupones del 100 % siguen produciendo `no_payment_required` + total 0 en sesión `complete`.
4. El webhook verificado (`checkout.session.completed`) registra `Order` + `Payment` aunque no exista `User`. El pedido queda `paid`, con `guestEmail` tomado de `customer_details.email`, y sin `Enrollment` todavía.
5. Se emite un token opaco de un solo uso: su SHA-256 se guarda en `Order.guestClaimTokenHash` y el token viaja solo en el correo. El correo enlaza a `/academia/activar?token=…`.
6. La pantalla de éxito (`?checkout=success&session_id=…`) consulta el estado de la sesión de Stripe y muestra “Pago recibido” + correo enmascarado + reenvío/recuperación. `confirm-checkout` puede adelantar el fulfillment si el webhook tarda; ambos comparten una transacción idempotente.
7. El enlace del correo abre la pantalla de activación. El usuario conecta una wallet (WaaP `Continuar` o Thirdweb) y firma SIWE una vez. No se pide un segundo OTP: abrir el enlace ya prueba el buzón.
8. `POST /api/academy/guest-purchases/claim` valida el token y el pago. Si la sesión ya tiene `userId`, solo adjunta la compra a esa cuenta. Si no, reutiliza `createMinimalAccount` con el correo verificado por el enlace y emite sesión. Después crea/actualiza el `Enrollment`, enlaza el `OrderItem`, asigna `Order.userId` y completa `Payment.userId`.
9. Si se abandona la página: el correo y el enlace son persistentes; además se puede pedir reenvío por correo o por `session_id` desde la pantalla de éxito o `/academia/activar`.

## 2. Identidad y compatibilidad

- **Cuenta existente:** si el correo pertenece a una cuenta, el flujo de claim devuelve `EMAIL_IN_USE` y no vincula la wallet ni fusiona cuentas. El usuario entra con su método original y la compra se adjunta a ese usuario. No se reescriben wallet primaria, MNS, Passport, roles ni compras existentes.
- **Compra con sesión:** si el comprador ya tiene sesión `userId`, el checkout sigue enviando `userId` y el fulfillment crea el `Enrollment` de inmediato (comportamiento anterior).
- **Cupones 100 %:** aceptados por `isCompletedZeroTotalCheckout`; generan pago de 0 y acceso, sin convertir el curso en gratuito.
- **USD/MXN:** el backend sigue resolviendo `resolveCheckoutCharge` y FX; el cliente solo manda la moneda preferida.
- **Idempotencia:** webhook, `confirm-checkout` y claim repiten operaciones sin duplicar `Payment`, `Enrollment` ni correo de reclamo. Un pedido de invitado ya reclamado responde como fulfillment repetido.
- **Schema:** `Order.userId` y `Payment.userId` pasan a nullable; se añaden `guestEmail`, `guestClaimTokenHash` (único), `guestClaimEmailSentAt`, `guestClaimedAt`. Migración: `prisma/migrations/20261217050000_guest_checkout/`. Rollback SQL anotado al final de la migración.

## 3. Auth / SIWE / WaaP

- **Mi cuenta:** `/academia/mi-cuenta` abre directamente el `MotusLoginModal` si no hay sesión.
- **Modal:** botón principal “Continuar” con Thirdweb (correo o Google). El passkey aparece cuando el dispositivo ya tiene uno guardado y se crea/víncula tras el primer login. Human Tech/WaaP queda visible como “Ya tengo cuenta con Human Tech” para las cuentas existentes. El modal completa SIWE después de conectar, excepto en `/academia/activar`, donde el claim maneja la sesión.
- **SIWE:** la compra de invitado no firma nada. El claim firma una sola vez; en `/academia/activar` se omite el auto `AccountSetupDialog` para no duplicar verificación OTP. En el resto del Hub, el modal de login completa SIWE después de conectar (Thirdweb principal; Human Tech/WaaP alterno).
- **WaaP:** inicialización con la forma oficial: `environment: 'production'`, `config.authenticationMethods`, `allowedSocials`, `styles.darkMode`, `showSecured`, `project.name/entryTitle`, `termsOfServiceUrl`/`privacyPolicyUrl`, `logo` como data URL base64 (se carga `/logo.svg` y se convierte en cliente). `wallet` solo se ofrece si hay WalletConnect project id.
- **CSS:** `#waap-wallet-iframe-container` mantiene el shell oficial full-viewport (`width/height: 100%`), y el wrapper/iframe quedan libres del `max-width: 100%` global. No se añaden transforms, filters, backdrop-filter ni opacity < 1 a ancestros del iframe (evita CAPTCHA IOV2). El JS existente sigue liberando pointer-events solo cuando el modal no está en uso.

## 4. Verificación local

```bash
npx prisma validate
npx prisma generate
npx tsc --noEmit
npx tsx --test lib/academy/guest-checkout.test.ts lib/academy/stripe-session.test.ts \
  lib/wallet/waap-config.test.ts lib/admin/academy-payments.test.ts
# Landing
npm test
```

QA manual pendiente (requiere Stripe test + Resend + DB local): compra de invitado con tarjeta test, cupón 100 %, moneda MXN y USD, webhook repetido, abandono + recuperación por enlace/reenvío, comprador con cuenta existente y comprador con wallet nueva. No se ejecutó cobro real.

## 5. Operación

- Stripe Dashboard debe tener una URL válida de términos de servicio; Checkout requiere el checkbox de términos. Nuestro `custom_text` enlaza a `${SITE_URL}/terms` y `${SITE_URL}/privacy`.
- `RESEND_API_KEY` + `SUPPORT_MAIL_FROM` (y `SUPPORT_MAIL_ENABLED` si aplica al plumbing) deben estar configurados. Si Resend falla, el pago queda registrado y el enlace se puede reenviar.
- No se tocaron Portal Clínico, Marketplace, terapia ni Stripe Connect. El webhook solo agregó el caso de curso invitado dentro del handler existente.
