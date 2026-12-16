import { isHiddenLegacyAcademySlug, isRouteBlockSlug } from './praxis-catalog'

/**
 * Public Academy catalog shows individually purchasable courses. The
 * progressive route blocks stay in the DB and keep working for existing
 * buyers/links, but are not offered as the public sales funnel.
 */
export function isPublicCatalogCourse(course: { slug: string }): boolean {
  return !isRouteBlockSlug(course.slug) && !isHiddenLegacyAcademySlug(course.slug)
}
