/** Normalize a Motus Name Service label (lowercase, no .motus suffix). */
export function normalizeMotusName(raw: string): string {
  return raw.toLowerCase().replace(/\.motus$/i, '').replace(/[^a-z0-9-]/g, '')
}

/** Public MNS display: `name.motus`, or null when no name is registered. */
export function formatMotusName(raw?: string | null): string | null {
  if (!raw?.trim()) return null
  const label = normalizeMotusName(raw)
  return label ? `${label}.motus` : null
}
