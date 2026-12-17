# Motus Passport

Motus Passport is the persistent achievements layer that belongs to the Hub
`User`, not to a wallet or a particular product. Academia, public professional
profiles and future surfaces can read the same awards.

## Data model

- `PassportBadge` — badge definition. `kind` + `criteria` describe its rule;
  category separates `academic` from `professional`; `imageUrl` and `sortOrder`
  control presentation. One definition is generated per course.
- `PassportAward` — immutable grant linked to `userId` and `badgeId`. The unique
  pair `(userId, badgeId)` prevents duplicates. It has no wallet relation.
- `PassportPreference` — per-user public sharing flag (`publicBadges`, default
  false). It is independent of `PSMProfile`.
- `PassportReward` / `PassportRewardGrant` — future reward definitions and
  per-user grants. The Portal Clínico invitation is seeded inactive; its
  commercial conditions are intentionally not defined.

## Award flow

- `lib/passport/award.ts` evaluates completed `Enrollment` rows, ensures the
  course badge definition, and uses `createMany({ skipDuplicates: true })`.
- The main completion hook is `POST /api/academy/lessons/[lessonId]/complete`;
  the legacy enrollment update and progress sync routes also trigger it.
- `GET /api/passport/me` re-evaluates idempotently so missed events heal.
- `scripts/seed-passport.ts` syncs all current courses, seeds the inactive Portal
  Clínico reward, and backfills historical completions.

New badge kinds can be introduced by adding a definition + evaluator without
changing the award/preference tables. New rewards use `PassportReward.criteria`
and a future evaluator.

## Privacy and public profile

- The Academy shelf lives in `/academia/mis-cursos` and calls
  `GET|PATCH /api/passport/me`; the landing allowlist exposes only that path.
- Public profiles reuse `/psicoterapia/[slug]`. The API loads
  `passportPreference` + `passportAwards`; `buildPublicPassport` returns badges
  only when the user opted in. MNS (`User.motusName`) is shown as the public
  handle when available; existing profile slugs remain stable.
- Academic badges are grouped separately from professional certifications. The
  existing professional verification is not reclassified as an academic badge.

## Out of scope

No NFTs/on-chain awards, wallets, ratings/reviews, rankings, points, new auth,
WorkAdventure integration or commercial activation of the Portal Clínico
invitation.
