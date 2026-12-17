# Academia standalone routing map (M4-A1)

> Source SDD: [m4-academy-launch](../../specs/m4-academy-launch.md).
> Scope of this Hub slice: independent Academia layout, individual-course catalog
> and Hub navigation. The landing repo and Vercel rewrite configuration are
> documented here as the exact contract to apply in `pd-md-landing-a`.

## Projects and domains

| Piece | Source | Vercel project | Domain |
|---|---|---|---|
| Academy landing / root | `PD-MD-LandingA` (`github.com/gerryalvrz/PD-MD-LandingA`, baseline `5017f52`) | `pd-md-landing-a` | `academia.motusdao.org` |
| Hub + LMS + APIs | this repo (`motusdao-hub`) | existing Hub project | `app.motusdao.org` |

There is no third project. The LMS, Prisma DB, Storage, Stripe account and admin
stay in the Hub. The Hub also still serves `/academia/*` directly for old links.

## Hub pages (served by the Hub; safe to expose through Academia)

- `/academia` — public individual-course catalog (route blocks hidden from the
  sales catalog; the old `#mis-cursos` anchor redirects to the dedicated page).
- `/academia/mis-cursos` — authenticated learner dashboard: purchased courses,
  progress, next lesson, Motus Passport shelf and membership controls. It also
  keeps previously purchased route-block courses accessible to their existing
  buyers.
- `/academia/[courseId]` — public course detail, price, curriculum, buy/login.
- `/academia/[courseId]/leccion/[lessonSlug]` — private player/progress.
- `/academia/biblioteca` — in-app iframe of the existing metaverse library map
  (`~/motusdao/biblioteca.wam`), with an option to open it in a new tab.
- `/academia/metaverso` — in-app iframe of the Academy metaverse world
  (`~/motusdao/academy.wam`), with an option to open it in a new tab.
- `/academia/mi-cuenta` — authenticated account surface: profile photo, editable
  name, account email, appearance preferences, a read-only list of linked wallet
  addresses, purchase history/receipts and logout. It reuses `User`, `Profile`,
  session auth, linked-wallet rows and existing order/payment rows; it never
  exposes wallet signing/linking controls, MNS, clinical data, professional
  onboarding or Web3 settings.
- `/academia/ia-para-psicologos` — legacy public course route (kept).
- Legacy route-block slugs resolve through `lib/academy/route-blocks.ts` and
  remain accessible by direct link for previous buyers.

Academia renders its own shell (`components/academy/AcademyShell.tsx`): brand,
a collapsible sidebar (burger toggle) with Catálogo, Mis cursos, Biblioteca,
Metaverso and Perfil, plus login/logout and the legal footer. Mis cursos is a
dedicated route (`/academia/mis-cursos`) rather than an accordion inside the
catalog; Catálogo stays a discovery-only page. Biblioteca opens the existing library map at
`metaverso.motusdao.org/~/motusdao/biblioteca.wam`; Metaverso opens
`metaverso.motusdao.org`. `/academia/*` bypasses the Hub `AppShell` (no Hub
sidebar, topbar, dashboard, Motty or Hub CTA). Hub sidebar no longer lists
Academia; the route still exists.

## Hub APIs required by the Academy surface

Only these paths should be proxied/rewritten from the Academia project. Never
proxy `/api/*` wholesale.

### Auth / session

- `POST /api/auth/nonce`
- `POST /api/auth/verify`
- `GET /api/auth/me`
- `POST /api/auth/logout`
- `GET /api/auth/academy-account` — provider-email evidence and existing-account status for the current unlinked session.
- `POST /api/auth/academy-account` — shared minimal-account setup used by the global auth dialog (legacy route name kept for rewrite compatibility). Default create creates `User` + minimal `Profile` + primary `LinkedWallet` + `ConsentRecord`; `mode=link` adds the verified signer to an existing active account.
- `POST /api/auth/academy-account/challenge` — email-code challenge for the same shared setup flow (`mode=create` default, `mode=link` for a separate link-code namespace).

### Catalog, enrollment and progress

- `GET /api/courses`
- `GET /api/academy/courses/[slug]`
- `GET /api/academy/courses/[slug]/lessons/[lessonSlug]`
- `GET /api/academy/lessons/[lessonId]/media-url`
- `POST /api/academy/lessons/[lessonId]/complete`
- `POST /api/academy/enrollments/[enrollmentId]/progress`
- `GET|POST /api/enrollments`
- `GET|PATCH /api/passport/me` — session-scoped Motus Passport collection and
  privacy preference; landing allowlist exposes this exact path only.
- `GET|PATCH /api/academy/account` — session-scoped account name and safe
  purchase/receipt summary for `/academia/mi-cuenta`.
- `POST /api/academy/account/avatar` — session-scoped avatar upload through the
  existing `avatars` bucket and `Profile` row.
- `GET /api/fx/usd-mxn`

### Checkout / subscriptions

- `GET /api/stripe/status`
- `POST /api/stripe/checkout-session`
- `POST /api/stripe/confirm-checkout`
- `GET /api/stripe/checkout-status`
- `POST /api/stripe/subscriptions/cancel`

Stripe webhooks stay registered against the Hub origin
(`https://app.motusdao.org/api/stripe/webhook`); they are not a browser route.

### Must NOT be exposed through Academia

`/api/admin/*`, `/api/auth/wallets/*` (only needed in Hub account UI),
`/api/psm/*`, `/api/psychat/*`, `/api/chat*`, `/api/matching/*`,
`/api/sessions/*`, `/api/jitsi/*`, `/api/onboarding/*`, `/api/agent/*`,
`/api/profile/*`, `/api/payments*`, `/api/orders*` and any other Hub/clinical
route. Add rewrites as an explicit allowlist, not a wildcard `/api/:path*`.

## Suggested external rewrites on the Academia project

Apply in the landing repo's `next.config.ts` / `vercel.json` (landing repo not
modified by this Hub slice):

```json
{
  "rewrites": [
    { "source": "/academia", "destination": "https://app.motusdao.org/academia" },
    { "source": "/academia/:path*", "destination": "https://app.motusdao.org/academia/:path*" },
    { "source": "/api/auth/:path*", "destination": "https://app.motusdao.org/api/auth/:path*" },
    { "source": "/api/courses", "destination": "https://app.motusdao.org/api/courses" },
    { "source": "/api/academy/:path*", "destination": "https://app.motusdao.org/api/academy/:path*" },
    { "source": "/api/passport/me", "destination": "https://app.motusdao.org/api/passport/me" },
    { "source": "/api/enrollments", "destination": "https://app.motusdao.org/api/enrollments" },
    { "source": "/api/fx/:path*", "destination": "https://app.motusdao.org/api/fx/:path*" },
    { "source": "/api/stripe/:path*", "destination": "https://app.motusdao.org/api/stripe/:path*" }
  ]
}
```

Prefer explicit `/api/auth/...` and `/api/stripe/...` path lists over the wildcard
forms above if the project does not need wallets, therapy Stripe routes or admin
Stripe views. `/api/auth/:path*` currently includes wallet-link routes; tighten
that before publishing if the landing app should not reach them.

### Assets and `/_next` collision test (must be verified in previews)

Hub HTML from a rewritten page references `/_next/static/...` assets on the
request host (`academia.motusdao.org`). The landing is also Next.js, so both apps
share the `/_next/static/*` namespace. Before publishing:

1. Deploy previews of both projects and request `/academia`, a course detail and
   a lesson.
2. Confirm every `/_next/static/chunks/*` and CSS URL returns the **Hub** asset,
   not a landing 404 or a different app's chunk. Compare `buildId`/asset hashes
   and run a hard reload + deep link.
3. If hashes/assets collide, do not ship a partial rewrite. Options are an
   explicit `assetPrefix` for the Hub document (e.g. `https://app.motusdao.org`
   via deployment env) or a middleware/routing solution that keeps document and
   asset origins aligned. Report the evidence before changing domains.
4. Remote Hub `next/image` requests on the Academia host (`/_next/image?...`)
   are validated by the landing Vercel image optimizer. The landing project
   must mirror the Hub's `images.remotePatterns` (Supabase storage and
   `i.postimg.cc`); otherwise Vercel returns `INVALID_IMAGE_OPTIMIZE_REQUEST` and
   avatars/covers appear broken only on the Academia domain.

Other static paths to check: `/logo.svg`, `/icon.svg`, `/favicon.ico`,
`/manifest.json`, `/robots.txt`, and any course cover images from Supabase
Storage (remote allowlist already includes `**.supabase.co`). Avoid rewriting
`/` or `/_next` wholesale to the Hub.

## Session, cookies and origins

- Session cookie `motus_session` is host-only, `HttpOnly`, `SameSite=Lax`,
  `Secure` in production. Academia and Hub therefore have independent cookies;
  identity is shared through the DB (`User.id` + `LinkedWallet`).
- Allowed SIWE hosts include `app.motusdao.org`, `academia.motusdao.org`,
  `NEXT_PUBLIC_APP_URL`/`NEXT_PUBLIC_SITE_URL` and `SIWE_ALLOWED_DOMAINS`.
  Add preview hosts explicitly to `SIWE_ALLOWED_DOMAINS` on both projects.
- Because Academy embeds the Metaverso, `/academia/*` pages on the Hub allow
  `https://academia.motusdao.org` as a frame ancestor in their CSP. Without it,
  opening `app.motusdao.org/academia/...` from inside the embedded Metaverso is
  blocked by the browser even though the route itself returns 200.
- Nonce issuance prefers the validated browser `Origin`/`Referer`, so a WaaP
  signature requested from `academia.motusdao.org` receives a SIWE message whose
  domain and URI match Academia, not the internal Hub host. Without this, WaaP
  rejects `personal_sign` even though the Hub allowlist accepts the signature.
- Production does not allow `localhost` by default. To preview SIWE locally,
  run the Hub locally on an allowed local origin (developments allows
  `localhost:3000` and `localhost:3001`), or explicitly add the preview host to
  `SIWE_ALLOWED_DOMAINS`; merely proxying a local landing to production will
  leave WaaP signing blocked by the domain check.
- SIWE verification checks domain **and** URI; state-changing auth requests reject
  unknown `Origin`/`Referer`; checkout success/cancel URLs use an allowlisted
  origin and preserve the course slug.
- WaaP and Thirdweb remain on the existing projects/credentials; no new auth
  project. The login modal puts correo/Google first and the Thirdweb fallback
  under “Ver otros métodos”.

## Landing CTA contract (for the landing repo follow-up)

- Point individual-course CTAs at `/academia/<published-slug>` on
  `academia.motusdao.org` (or the absolute Hub URL if a card is shown outside
  the rewritten path). Do not link the progressive Génesis → Fundamentos →
  Praxis route as the required funnel.
- Use only courses that are `isPublished` in the Hub catalog; do not invent
  slugs, prices or availability. Hub catalog source: `GET /api/courses`
  filtered by `lib/academy/route-blocks.ts` to hide route blocks publicly.
- Keep the existing landing root page and brand; only offer/catalog copy and CTA
  destinations change.
