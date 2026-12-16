# Academia — minimal account and simplified checkout

Slice **M4-A1-B** of [m4-academy-launch](../../specs/m4-academy-launch.md).

## What changed

- Login is WaaP/Human Tech first everywhere (including Safari). The modal shows
  **correo** and **Google** as primary actions; wallets, other socials, phone and
  the Thirdweb fallback live under **Ver otros métodos**.
- A new student can buy a course without the clinical onboarding wizard. After
  WaaP + SIWE, a verified wallet with no `User` gets an inline form on the course
  page: email → code → terms/privacy → Stripe.
- Account creation is transactional/idempotent and keeps `registrationCompleted`
  false, role `usuario`, and no PSM/clinical profile.

## API contract

| Method | Route | Auth | Notes |
|---|---|---|---|
| POST | `/api/auth/academy-account/challenge` | SIWE session (`motus_session`) | Sends a 6-digit code through Resend. Returns `409` with an actionable `code` when the email/wallet already belongs to another account. |
| POST | `/api/auth/academy-account` | SIWE session + email code | Body: `email`, `code`, `consentToTerms`, `consentToPrivacy`, optional provider metadata. Creates `User` + primary `LinkedWallet` + `ConsentRecord` (`source: academy`), re-issues the session cookie. |

Existing endpoints are unchanged: `/api/auth/nonce`, `/api/auth/verify`,
`/api/auth/me`, `/api/stripe/checkout-session`, confirmation/webhook and
enrollment gates.

### Identity rules

- Email ownership is proven only by the out-of-band code. Browser-declared
  email/provider fields are never proof of identity.
- Codes use the existing `AuthNonce` table under the synthetic key
  `academy-email:<wallet>:<email>` (single-use, 5-minute expiry, any wrong
  attempt invalidates the challenge). No Prisma migration is needed.
- Existing `User` for the wallet is reused (session refreshed); a different
  account for the email or wallet returns `EMAIL_IN_USE`, `WALLET_IN_USE`,
  `IDENTITY_CONFLICT` or `SOFT_DELETED` and never creates/links/merges.
- Checkout remains server-priced and idempotent; cancelling returns to the
  course without access, paying polls confirmation and grants access without
  asking for a second payment.

### Session/origin checks

- SIWE domain **and** URI must be in the allowlist
  (`app.motusdao.org`, `academia.motusdao.org`, `NEXT_PUBLIC_APP_URL` /
  `NEXT_PUBLIC_SITE_URL`, `SIWE_ALLOWED_DOMAINS`). Preview hosts must be added
  explicitly.
- State-changing auth requests reject an unknown `Origin`/`Referer`.
- Checkout success/cancel URLs use an allowlisted origin and preserve the course
  slug.
- Session cookie stays host-only `HttpOnly`, `SameSite=Lax`, `Secure` in
  production, with the current 3-day/idle policy. Sharing identity between Hub
  and Academia does not share cookies.

## Required environment

- `RESEND_API_KEY` and `SUPPORT_MAIL_FROM` (e.g. `MotusDAO <contact@motusdao.org>`)
  in the Hub Vercel project. Without `RESEND_API_KEY` the challenge endpoint
  returns `503` with an actionable message and no account is created.
- Add `SIWE_ALLOWED_DOMAINS` for preview domains when testing rewrites, e.g.
  `preview-academia.vercel.app,preview-hub.vercel.app`.
- Keep the existing WaaP and Thirdweb envs; no new auth project is required.

## Rollback

Revert the slice commit. No schema migration was applied; accounts created
during the slice stay in `User`/`LinkedWallet`/`ConsentRecord` and remain
usable through the standard SIWE login. The only new rows are synthetic
`AuthNonce` challenges that expire in 5 minutes.
