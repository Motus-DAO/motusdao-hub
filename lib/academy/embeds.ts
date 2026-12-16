export const ACADEMY_EMBEDS = {
  biblioteca: {
    label: 'Biblioteca',
    iframeSrc: 'https://metaverso.motusdao.org/~/motusdao/biblioteca.wam',
  },
  metaverso: {
    label: 'Metaverso',
    iframeSrc: 'https://metaverso.motusdao.org/~/motusdao/academy.wam',
  },
} as const

export type AcademyEmbedKey = keyof typeof ACADEMY_EMBEDS
