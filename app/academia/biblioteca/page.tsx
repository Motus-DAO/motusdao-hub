import type { Metadata } from 'next'
import { AcademyEmbedPanel } from '@/components/academy/AcademyEmbedPanel'

export const metadata: Metadata = {
  title: 'Biblioteca · Academia MotusDAO',
}

export default function AcademiaBibliotecaPage() {
  return <AcademyEmbedPanel embed="biblioteca" />
}
