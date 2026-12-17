/**
 * Defaults for the minimal Profile created with a new Hub account.
 * Professional onboarding can replace these values later; this keeps the
 * account usable (name/avatar editable, no clinical data required).
 */
export const MINIMAL_ACCOUNT_PROFILE_DEFAULTS = {
  telefono: '',
  fechaNacimiento: new Date('1990-01-01T00:00:00.000Z'),
  ciudad: '',
  pais: '',
  language: 'es',
} as const

export function minimalAccountProfileData() {
  return {
    nombre: '',
    apellido: '',
    ...MINIMAL_ACCOUNT_PROFILE_DEFAULTS,
  }
}
