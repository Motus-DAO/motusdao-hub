import type { Metadata } from 'next'
import { AcademyEmbedPanel } from '@/components/academy/AcademyEmbedPanel'

export const metadata: Metadata = {
  title: 'Metaverso · Academia MotusDAO',
}

export default function AcademiaMetaversoPage() {
  return <AcademyEmbedPanel embed="metaverso" />
}
