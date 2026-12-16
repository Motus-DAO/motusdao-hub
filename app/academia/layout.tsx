import type { Metadata } from 'next'
import { AcademyShell } from '@/components/academy/AcademyShell'

export const metadata: Metadata = {
  title: 'Academia MotusDAO',
  description: 'Cursos individuales de formación clínica de Academia MotusDAO',
}

export default function AcademiaLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return <AcademyShell>{children}</AcademyShell>
}
