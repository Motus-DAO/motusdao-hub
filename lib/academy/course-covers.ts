/**
 * Optimized course covers shared with the Academy landing. Slugs without a
 * mapped cover keep their stored imageUrl (or render the placeholder).
 */
export const COURSE_COVER_BY_SLUG: Readonly<Record<string, string>> = {
  'escucha-clinica-patrones': '/cursos/escucha-clinica-patrones.webp',
  'etica-intervencion-conversacion': '/cursos/etica-intervencion-conversacion.webp',
  'formulacion-casos-hipotesis': '/cursos/formulacion-casos-hipotesis.webp',
  'programa-avanzado-logica-discurso-clinica':
    '/cursos/programa-avanzado-logica-discurso-clinica.webp',
  'razonamiento-clinico-discurso': '/cursos/razonamiento-clinico-discurso.webp',
}

export function courseCoverSrc(course: {
  slug: string
  imageUrl?: string | null
}): string | null {
  return COURSE_COVER_BY_SLUG[course.slug] ?? course.imageUrl ?? null
}
