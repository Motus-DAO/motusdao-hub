/**
 * Compatibility facade for the former Academy-only minimal account flow.
 * The shared implementation lives in ./account-setup and is used by the Hub
 * authentication setup gate as well as the legacy /api/auth/academy-account
 * endpoints.
 */
export {
  ACCOUNT_SETUP_EMAIL_CHALLENGE_PREFIX as ACADEMY_EMAIL_CHALLENGE_PREFIX,
  normalizeAccountEmail as normalizeAcademyEmail,
  isValidAccountEmail as isValidAcademyEmail,
  accountEmailChallengeKey as academyEmailChallengeKey,
  decideMinimalAccount as decideAcademyAccount,
  requestMinimalAccountEmailCode as requestAcademyEmailCode,
  verifyMinimalAccountEmailCode as verifyAcademyEmailCode,
  createMinimalAccount as createMinimalAcademyAccount,
} from './account-setup'

export type {
  MinimalAccountIdentityLookup as AcademyAccountIdentityLookup,
  MinimalAccountDecision as AcademyAccountDecision,
  MinimalAccountResult as MinimalAcademyAccountResult,
} from './account-setup'
