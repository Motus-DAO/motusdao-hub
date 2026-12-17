'use client'

import { useState } from 'react'
import Link from 'next/link'
import { motion } from 'framer-motion'
import { CheckCircle2, Loader2, Mail, RotateCw } from 'lucide-react'
import { CTAButton } from '@/components/ui/CTAButton'
import { authFetch } from '@/lib/auth/client'

export type GuestCheckoutStatus = {
  paid: boolean
  claimed: boolean
  emailMasked: string | null
  courseSlug: string | null
}

export function GuestCheckoutSuccessPanel({
  sessionId,
  status,
  courseSlug,
  errorMessage,
}: {
  sessionId: string | null
  status: GuestCheckoutStatus | null
  courseSlug: string | null
  errorMessage?: string | null
}) {
  const [resending, setResending] = useState(false)
  const [resendNotice, setResendNotice] = useState<string | null>(null)
  const [resendError, setResendError] = useState<string | null>(null)

  const handleResend = async () => {
    if (!sessionId) return
    setResending(true)
    setResendNotice(null)
    setResendError(null)
    try {
      const response = await authFetch('/api/academy/guest-purchases/resend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId }),
      })
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: string }
        throw new Error(body.error || 'No se pudo reenviar el correo.')
      }
      setResendNotice('Reenviamos el enlace a tu correo.')
    } catch (error) {
      setResendError(
        error instanceof Error ? error.message : 'No se pudo reenviar el correo.'
      )
    } finally {
      setResending(false)
    }
  }

  if (!status || !status.paid) {
    return (
      <div className="space-y-4">
        <motion.div
          initial={{ opacity: 0, y: 8, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          className="rounded-xl border border-green-400/30 bg-green-500/10 p-4"
        >
          <div className="mb-2 flex items-center gap-2 text-green-300">
            <Loader2 className="h-5 w-5 animate-spin" />
            <span className="text-sm font-semibold">Confirmando tu pago…</span>
          </div>
          <p className="text-xs text-green-200/90">
            Estamos verificando el pago con Stripe. Esto suele tardar solo unos segundos.
          </p>
          {errorMessage ? (
            <p className="mt-2 text-xs text-red-300">{errorMessage}</p>
          ) : null}
        </motion.div>
      </div>
    )
  }

  if (status.claimed) {
    return (
      <div className="space-y-4">
        <motion.div
          initial={{ opacity: 0, y: 8, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          className="rounded-xl border border-green-400/30 bg-green-500/10 p-4"
        >
          <div className="mb-2 flex items-center gap-2 text-green-300">
            <CheckCircle2 className="h-5 w-5" />
            <span className="text-sm font-semibold">Tu compra ya está activa</span>
          </div>
          <p className="text-xs text-green-200/90">
            Esta compra ya se reclamó en una cuenta. Inicia sesión con esa cuenta para abrir el curso.
          </p>
        </motion.div>
        <Link href={status.courseSlug ? `/academia/${status.courseSlug}` : '/academia/mis-cursos'}>
          <CTAButton size="lg" className="w-full">
            Ver el curso
          </CTAButton>
        </Link>
      </div>
    )
  }

  const nextCourseSlug = status.courseSlug ?? courseSlug

  return (
    <div className="space-y-4">
      <motion.div
        initial={{ opacity: 0, y: 8, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        className="rounded-xl border border-green-400/30 bg-green-500/10 p-4"
      >
        <div className="mb-2 flex items-center gap-2 text-green-300">
          <CheckCircle2 className="h-5 w-5" />
          <span className="text-sm font-semibold">¡Pago recibido!</span>
        </div>
        <p className="text-xs text-green-200/90">
          Enviamos un correo a{' '}
          <span className="font-medium text-green-100">
            {status.emailMasked ?? 'tu correo'}
          </span>{' '}
          para activar tu cuenta y reclamar el curso.
        </p>
        <p className="mt-2 text-xs text-green-200/80">
          Puedes cerrar esta página: el enlace del correo también sirve para recuperar tu
          compra más tarde.
        </p>
        {status.emailMasked ? (
          <p className="mt-2 text-xs text-green-200/80">
            Si ya tienes una cuenta de MotusDAO, usa tu método de inicio de sesión original.
            No fusionamos cuentas por coincidencia de correo.
          </p>
        ) : null}
      </motion.div>

      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={() => void handleResend()}
          disabled={resending || !sessionId}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 px-4 py-2 text-sm font-medium text-foreground/90 transition hover:bg-white/5 disabled:opacity-50"
        >
          {resending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <RotateCw className="h-4 w-4" />
          )}
          {resending ? 'Reenviando…' : 'Reenviar correo de activación'}
        </button>
        <Link
          href="/academia/activar"
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 px-4 py-2 text-sm font-medium text-foreground/90 transition hover:bg-white/5"
        >
          <Mail className="h-4 w-4" />
          Recuperar mi compra
        </Link>
        {nextCourseSlug ? (
          <Link
            href={`/academia/${nextCourseSlug}`}
            className="text-center text-xs text-muted-foreground underline-offset-2 hover:underline"
          >
            Volver al curso
          </Link>
        ) : null}
      </div>

      {resendNotice ? (
        <p className="text-center text-xs text-emerald-300">{resendNotice}</p>
      ) : null}
      {resendError ? (
        <p className="text-center text-xs text-red-300">{resendError}</p>
      ) : null}
    </div>
  )
}
