# Minimal account setup (shared Hub auth flow)

Slice **M4-A1-B** of [m4-academy-launch](../../specs/m4-academy-launch.md),
extended into one Hub-wide authentication setup flow.

## What changed

- Login uses Thirdweb first (email or Google) with Human Tech/WaaP kept as the alternate path for existing accounts. Passkey is offered as a shortcut only after the first login on that device.
- After SIWE, the shared auth layer (`SiweSessionProvider`) looks for the
  `User` behind the signer. Existing users continue normally.
- A wallet without a `User` gets **one blocking setup dialog** rendered globally
  by `SiweSessionProvider`. Pages, lessons and checkout no longer render their
  own account-creation form or "wallet not linked" state.
- The dialog collects a verified email (reusing trusted thirdweb evidence when
  available, otherwise a code) and terms/privacy consent. On success the server
  creates, in one transaction, the minimal `User`, a minimal `Profile`, the
  primary `LinkedWallet` and a `ConsentRecord`.
- New accounts keep `registrationCompleted: false`, role `usuario`, and no
  PSM/clinical profile. Professional verification for Marketplace is unchanged.
- The original action continues after setup: `signIn()` waits for the dialog,
  so checkout, lesson enrollment and other post-login callbacks do not need a
  second click or a page reload.

## Provider email policy

- **Thirdweb:** the server resolves the user with `getUser` (secret key
  required), accepts the email only when the same address appears in a linked
  profile, and lets a new account reuse that verified email without an OTP.
  This is server evidence, not a browser-declared value.
- **WaaP/Human Tech:** the browser SDK's `requestEmail()` returns a
  provider-verified address, but it does not expose a signed attestation or a
  server endpoint the Hub can verify. That email is only used as a prefill;
  WaaP accounts continue through the OTP flow.
- The WaaP cache is restored only when its wallet address matches the current
  wallet; a previous wallet's email is cleared.
- If the verified provider email belongs to an existing Hub account, the setup
  dialog offers a secure link. When the server-verified provider email matches
  the account, the user links the new wallet without another OTP. A WaaP email
  still requires the fresh-code flow because WaaP has no server attestation.

### Passkeys

For the current pre-launch rollout (all existing accounts are testers), set
`NEXT_PUBLIC_THIRDWEB_PASSKEY_DOMAIN=motusdao.org` in Vercel **Production** so a
passkey works on both `app.motusdao.org` and `academia.motusdao.org`. Leave it
unset in local development and in previews hosted on `*.vercel.app`; Thirdweb
then uses the browser hostname. Do not use the production RP ID on a preview
host.

Changing the RP ID invalidates passkeys created with the previous
`app.motusdao.org` / `academia.motusdao.org` IDs: testers must remove old
credentials and register new ones. Once the product is public, treat any future
change to this variable as a planned migration.

Passkey activation is offered after the first Thirdweb in-app login via
`linkProfile({ strategy: "passkey", type: "sign-up" })`. The Thirdweb connect
modal only includes passkey when `hasStoredPasskey` finds a credential on that
device. The login modal also has a separate **“Ya tengo passkey”** button that
only calls `type: "sign-in"`; it works with platform-synced passkeys (iCloud
Keychain / Google Password Manager) even when Thirdweb has no local credential
ID, and it never creates a wallet. Perfil → Passkeys lists linked passkeys,
adds one on the current device, and removes one while keeping at least one
other auth method. Google or email remains the primary/recovery path; a passkey
is never the only authentication method for an account created by this flow.

## API contract

| Method | Route | Auth | Notes |
|---|---|---|---|
| GET | `/api/auth/academy-account` | SIWE session (`motus_session`) | Returns the provider email evidence for an unlinked session and whether it belongs to an existing active Hub account. |
| POST | `/api/auth/academy-account/challenge` | SIWE session | Body: `email`, `mode` (`create` default, or `link`). Sends a 6-digit code through Resend. `create` returns `409` with an actionable code when the email/wallet is unavailable; `link` uses a separate code namespace and sends only for an existing active account. |
| POST | `/api/auth/academy-account` | SIWE session + verification | Body: `email`, optional `code`, `mode` (`create` default, or `link`), consents for creation, optional provider metadata. Create makes `User` + `Profile` + primary `LinkedWallet` + `ConsentRecord`; link only adds the verified wallet to an existing active User. Both re-issue the session cookie. |

The route names are retained for compatibility with the existing Academia
rewrites. Both the Hub and the rewritten Academy pages call the same endpoints
and the same implementation in `lib/auth/account-setup.ts`.

Existing endpoints remain unchanged: `/api/auth/nonce`, `/api/auth/verify`,
`/api/auth/me`, `/api/stripe/checkout-session`, confirmation/webhook and
enrollment gates.

### Identity rules

- Email ownership is proven by the out-of-band code, or for new-account
  creation by Thirdweb's server-side user API when its email is also present in
  a linked profile. Browser-declared email/provider fields are never proof.
- Creation codes use the existing `AuthNonce` table under the synthetic key
  `academy-email:<wallet>:<email>`; link codes use a separate
  `account-link-email:<wallet>:<email>` namespace. Both are single-use,
  5-minute, and invalidated by a wrong attempt. No Prisma migration is needed.
- Wallet lookup checks every `LinkedWallet` address as well as
  `User.eoaAddress`. Existing `User` for the wallet is reused (session
  refreshed); a different account for the email or wallet returns
  `EMAIL_IN_USE`, `WALLET_IN_USE`, `IDENTITY_CONFLICT` or `SOFT_DELETED` and
  never creates/links/merges automatically.
- Linking an existing account adds the current wallet to `LinkedWallet` without
  rewriting its canonical `userId`, primary address, role, purchases, Passport
  or MNS rows. A legacy account with no wallet rows gets its original
  `User.eoaAddress` backfilled as primary before the new wallet is linked.
- The creation transaction is idempotent/retry-safe under unique-constraint
  races.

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
  returns `503` with an actionable message and no code is sent.
- `THIRDWEB_SECRET_KEY` in the Hub Vercel project enables the server-side
  `getUser` lookup used for verified email reuse. Keep it server-only; do not
  prefix it with `NEXT_PUBLIC_`. Without it, Thirdweb accounts fall back to OTP.
- Add `SIWE_ALLOWED_DOMAINS` for preview domains when testing rewrites, e.g.
  `preview-academia.vercel.app,preview-hub.vercel.app`.
- Keep the existing client WaaP and Thirdweb envs; no new auth project is
  required.

## Rollback

Revert the auth-flow change. No schema migration was applied; accounts created
during the flow stay in `User`/`Profile`/`LinkedWallet`/`ConsentRecord` and
remain usable through the standard SIWE login. The only new rows are synthetic
`AuthNonce` challenges that expire in 5 minutes.
