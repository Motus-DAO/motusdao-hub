'use client'

import { Suspense, useCallback, useEffect, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { CheckCircle2, Loader2, Mail, ShieldCheck } from 'lucide-react'
import { CTAButton } from '@/components/ui/CTAButton'
import { GlassCard } from '@/components/ui/GlassCard'
import { GradientText } from '@/components/ui/GradientText'
import { Section } from '@/components/ui/Section'
import {
  authFetch,
  establishSiweSession,
  fetchAppSession,
  isUserRejectedSignError,
} from '@/lib/auth/client'
import { useSiweSession } from '@/lib/auth/use-siwe-session'
import { SignMessageError, withSignTimeout } from '@/lib/auth/signing'
import { SIWE_SIGN_TIMEOUT_MS } from '@/lib/auth/hub-session'
import { useWallet, useWalletProvider } from '@/lib/wallet'
import { SITE_URL } from '@/lib/constants'

type ClaimPreview = {
  valid: boolean
  claimed: boolean
  course: { title: string; slug: string } | null
  emailMasked: string | null
  existingAccount: boolean
}

type ClaimResult = {
  success: boolean
  userId: string
  created: boolean
  alreadyClaimed: boolean
  enrollmentId: string
  course: { title: string; slug: string } | null
}

function ClaimFrame({ children }: { children: React.ReactNode }) {
  return (
    <Section padding="md">
      <div className="mx-auto w-full max-w-2xl px-4 sm:px-6">
        <GradientText as="h1" className="text-3xl font-bold sm:text-4xl">
          Activa tu compra
        </GradientText>
        <p className="mt-2 text-sm text-muted-foreground sm:text-base">
          Reclama el curso que ya pagaste y entra a tu cuenta de Academia.
        </p>
        <GlassCard className="mt-8 p-5 sm:p-8">{children}</GlassCard>
      </div>
    </Section>
  )
}

function ResendForm() {
  const [email, setEmail] = useState('')
  const [sending, setSending] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSending(true)
    setNotice(null)
    setError(null)
    try {
      const response = await authFetch('/api/academy/guest-purchases/resend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      })
      const body = (await response.json().catch(() => ({}))) as { error?: string }
      if (!response.ok) throw new Error(body.error || 'No se pudo reenviar el correo.')
      setNotice('Si hay una compra pendiente con ese correo, enviamos el enlace de activación.')
      setEmail('')
    } catch (sendError) {
      setError(
        sendError instanceof Error ? sendError.message : 'No se pudo reenviar el correo.'
      )
    } finally {
      setSending(false)
    }
  }

  return (
    <form onSubmit={(event) => void handleSubmit(event)} className="space-y-3">
      <label className="block space-y-1.5 text-xs text-muted-foreground">
        <span>Correo usado en la compra</span>
        <input
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="tu@correo.com"
          autoComplete="email"
          className="w-full rounded-xl border border-border bg-background/60 px-3 py-2 text-sm text-foreground outline-none transition focus:border-primary/50 focus:ring-1 focus:ring-primary/30"
        />
      </label>
      <CTAButton type="submit" className="w-full gap-2" disabled={sending || !email.trim()}>
        {sending ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Mail className="h-4 w-4" />
        )}
        Reenviar enlace de activación
      </CTAButton>
      {notice ? <p className="text-xs text-emerald-400">{notice}</p> : null}
      {error ? <p className="text-xs text-red-400">{error}</p> : null}
    </form>
  )
}

function ActivateInner() {
  const searchParams = useSearchParams()
  const token = searchParams.get('token')?.trim() ?? ''

  const { ready, authenticated, user, providerId, login } = useWallet()
  const { provider, isReady: providerReady } = useWalletProvider()
  const {
    signing,
    signError,
    isSessionReady,
    sessionUserId,
    eoaAddress,
    refresh,
  } = useSiweSession()

  const [preview, setPreview] = useState<ClaimPreview | null>(null)
  const [loadingPreview, setLoadingPreview] = useState(true)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [localSession, setLocalSession] = useState<{ userId: string | null } | null>(null)
  const [acceptTerms, setAcceptTerms] = useState(false)
  const [acceptPrivacy, setAcceptPrivacy] = useState(false)
  const [signingLocal, setSigningLocal] = useState(false)
  const [claiming, setClaiming] = useState(false)
  const [claimError, setClaimError] = useState<string | null>(null)
  const [claimResult, setClaimResult] = useState<ClaimResult | null>(null)

  useEffect(() => {
    if (!token) {
      setLoadingPreview(false)
      setPreviewError('Abre el enlace que enviamos a tu correo después del pago.')
      return
    }
    let cancelled = false
    setLoadingPreview(true)
    setPreviewError(null)
    fetch(`/api/academy/guest-purchases/claim?token=${encodeURIComponent(token)}`, {
      cache: 'no-store',
    })
      .then(async (response) => {
        const body = (await response.json().catch(() => ({}))) as
          | ClaimPreview
          | { error?: string }
        if (!response.ok) {
          throw new Error('error' in body && body.error ? body.error : 'Enlace inválido o vencido')
        }
        if (!cancelled) setPreview(body as ClaimPreview)
      })
      .catch((error) => {
        if (!cancelled) {
          setPreview(null)
          setPreviewError(
            error instanceof Error ? error.message : 'Enlace inválido o vencido'
          )
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPreview(false)
      })
    return () => {
      cancelled = true
    }
  }, [token])

  const ensureSignedSession = useCallback(async (): Promise<string | null> => {
    if (isSessionReady) return sessionUserId
    if (localSession) return localSession.userId
    if (!provider) {
      throw new Error('Wallet no disponible. Recarga la página e intenta de nuevo.')
    }

    setSigningLocal(true)
    try {
      const authProvider =
        providerId === 'external'
          ? 'external'
          : providerId === 'privy'
            ? 'privy'
            : providerId === 'thirdweb'
              ? 'thirdweb'
              : 'waap'

      await withSignTimeout(
        establishSiweSession({
          waapProvider: provider,
          authProvider,
          authProviderId: user?.id,
          eoaAddress: eoaAddress ?? undefined,
        }),
        SIWE_SIGN_TIMEOUT_MS,
        'La firma tardó demasiado. Revisa si hay un popup de wallet bloqueado e intenta de nuevo.'
      )
      const session = await fetchAppSession()
      if (!session.authenticated) {
        throw new Error('No pudimos guardar tu sesión. Revisa las cookies del navegador.')
      }
      setLocalSession({ userId: session.userId })
      return session.userId
    } finally {
      setSigningLocal(false)
    }
  }, [
    isSessionReady,
    sessionUserId,
    localSession,
    provider,
    providerId,
    user?.id,
    eoaAddress,
  ])

  const handleClaim = async () => {
    setClaimError(null)
    setClaiming(true)
    try {
      const currentUserId = await ensureSignedSession()
      if (!currentUserId && (!acceptTerms || !acceptPrivacy)) {
        setClaimError('Acepta los términos y la política de privacidad para crear tu cuenta.')
        return
      }

      const response = await authFetch('/api/academy/guest-purchases/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token,
          consentToTerms: acceptTerms,
          consentToPrivacy: acceptPrivacy,
        }),
      })
      const body = (await response.json().catch(() => ({}))) as
        | ClaimResult
        | { error?: string }
      if (!response.ok) {
        throw new Error('error' in body && body.error ? body.error : 'No se pudo activar tu compra.')
      }
      setClaimResult(body as ClaimResult)
      await refresh().catch(() => undefined)
    } catch (error) {
      if (error instanceof SignMessageError) {
        setClaimError(error.message)
      } else if (isUserRejectedSignError(error)) {
        setClaimError('Rechazaste la firma. Intenta de nuevo y acepta la solicitud en tu wallet.')
      } else {
        setClaimError(
          error instanceof Error ? error.message : 'No se pudo activar tu compra.'
        )
      }
    } finally {
      setClaiming(false)
    }
  }

  if (loadingPreview) {
    return (
      <ClaimFrame>
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Revisando tu compra…
        </div>
      </ClaimFrame>
    )
  }

  if (claimResult) {
    const slug = claimResult.course?.slug ?? preview?.course?.slug ?? null
    return (
      <ClaimFrame>
        <div className="space-y-4">
          <div className="rounded-xl border border-green-400/30 bg-green-500/10 p-4">
            <div className="flex items-center gap-2 text-green-300">
              <CheckCircle2 className="h-5 w-5" />
              <p className="text-sm font-semibold">¡Tu compra está activa!</p>
            </div>
            <p className="mt-2 text-xs text-green-200/90">
              {claimResult.alreadyClaimed
                ? 'Esta compra ya estaba reclamada en tu cuenta.'
                : claimResult.created
                  ? 'Creamos tu cuenta y activamos el acceso al curso.'
                  : 'Agregamos el curso a tu cuenta existente sin modificar tu wallet, MNS ni Passport.'}
            </p>
          </div>
          <div className="flex flex-col gap-2">
            {slug ? (
              <Link href={`/academia/${slug}`}>
                <CTAButton size="lg" className="w-full">
                  Ir a mi curso
                </CTAButton>
              </Link>
            ) : null}
            <Link
              href="/academia/mis-cursos"
              className="text-center text-sm text-mauve-300 underline-offset-2 hover:underline"
            >
              Ver mis cursos
            </Link>
          </div>
        </div>
      </ClaimFrame>
    )
  }

  if (!preview) {
    return (
      <ClaimFrame>
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            {previewError || 'Enlace inválido o vencido.'}
          </p>
          <div className="rounded-xl border border-border bg-foreground/5 p-4">
            <p className="mb-3 text-sm font-medium">Recupera tu compra con tu correo</p>
            <ResendForm />
          </div>
        </div>
      </ClaimFrame>
    )
  }

  if (preview.claimed) {
    return (
      <ClaimFrame>
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Esta compra ya fue reclamada. Inicia sesión con la cuenta que la activó para abrir
            el curso.
          </p>
          {preview.course ? (
            <p className="text-sm font-medium">{preview.course.title}</p>
          ) : null}
          <Link href="/academia/mi-cuenta">
            <CTAButton className="w-full">Ir a mi cuenta</CTAButton>
          </Link>
        </div>
      </ClaimFrame>
    )
  }

  const legalBase = SITE_URL.replace(/\/$/, '')
  const hasSession = isSessionReady || Boolean(localSession?.userId)

  return (
    <ClaimFrame>
      <div className="space-y-4">
        {preview.course ? (
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Curso pagado</p>
            <p className="mt-1 text-lg font-semibold">{preview.course.title}</p>
            {preview.emailMasked ? (
              <p className="mt-1 text-xs text-muted-foreground">
                Enlace enviado a <span className="font-medium">{preview.emailMasked}</span>
              </p>
            ) : null}
          </div>
        ) : null}

        {!authenticated ? (
          <>
            {preview.existingAccount ? (
              <p className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs leading-relaxed text-amber-200">
                Este correo ya tiene una cuenta de MotusDAO. Inicia sesión con tu método
                original para conservar tu wallet, MNS y Passport. No vinculamos cuentas
                automáticamente por coincidencia de correo.
              </p>
            ) : null}
            <CTAButton
              type="button"
              size="lg"
              className="w-full"
              disabled={!ready}
              onClick={() => void login().catch(() => undefined)}
            >
              {ready ? 'Continuar' : 'Cargando…'}
            </CTAButton>
          </>
        ) : (
          <>
            <div className="rounded-xl border border-border bg-foreground/5 p-3 text-xs leading-relaxed text-muted-foreground">
              {hasSession
                ? 'Tu sesión está verificada. Reclama el curso en tu cuenta actual.'
                : 'Firma un mensaje para verificar tu wallet (no cuesta gas ni mueve fondos). Después reclamamos el curso.'}
            </div>
            {!hasSession ? (
              <>
                <label className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={acceptTerms}
                    onChange={(event) => setAcceptTerms(event.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    Acepto los{' '}
                    <a
                      href={`${legalBase}/terms`}
                      target="_blank"
                      rel="noreferrer"
                      className="underline underline-offset-2"
                    >
                      términos
                    </a>
                    .
                  </span>
                </label>
                <label className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={acceptPrivacy}
                    onChange={(event) => setAcceptPrivacy(event.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    Acepto la{' '}
                    <a
                      href={`${legalBase}/privacy`}
                      target="_blank"
                      rel="noreferrer"
                      className="underline underline-offset-2"
                    >
                      política de privacidad
                    </a>
                    .
                  </span>
                </label>
              </>
            ) : null}
            <CTAButton
              type="button"
              size="lg"
              className="w-full gap-2"
              disabled={
                claiming ||
                signingLocal ||
                signing ||
                (!hasSession && !providerReady)
              }
              onClick={() => void handleClaim()}
            >
              {claiming || signingLocal || signing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ShieldCheck className="h-4 w-4" />
              )}
              {hasSession ? 'Reclamar curso' : 'Firmar y activar mi compra'}
            </CTAButton>
            {!hasSession && !acceptTerms ? (
              <p className="text-xs text-muted-foreground">
                Si ya tienes una cuenta de MotusDAO, no necesitas aceptar de nuevo: la compra
                se agrega a tu cuenta existente.
              </p>
            ) : null}
          </>
        )}

        {claimError || signError ? (
          <p className="text-sm text-red-400" role="alert">
            {claimError || signError}
          </p>
        ) : null}

        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer">¿No encuentras el correo o el enlace?</summary>
          <div className="mt-3 rounded-xl border border-border bg-foreground/5 p-4">
            <ResendForm />
          </div>
        </details>
      </div>
    </ClaimFrame>
  )
}

export default function ActivatePage() {
  return (
    <Suspense
      fallback={
        <ClaimFrame>
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Cargando…
          </div>
        </ClaimFrame>
      }
    >
      <ActivateInner />
    </Suspense>
  )
}
