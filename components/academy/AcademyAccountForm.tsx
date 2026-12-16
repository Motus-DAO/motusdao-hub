'use client'

import { useEffect, useState } from 'react'
import { AlertCircle, Loader2, Mail } from 'lucide-react'
import { CTAButton } from '@/components/ui/CTAButton'
import { authFetch } from '@/lib/auth/client'
import { SITE_URL } from '@/lib/constants'
import { getWalletIdentity, useWallet } from '@/lib/wallet'

const inputClass =
  'w-full rounded-xl border border-white/15 bg-black/20 px-3 py-2 text-sm text-foreground outline-none transition focus:border-mauve-400/60 focus:ring-1 focus:ring-mauve-400/40'

export function AcademyAccountForm({
  onAccountReady,
}: {
  onAccountReady: () => Promise<void> | void
}) {
  const { user, providerId } = useWallet()
  const walletEmail = user?.email?.address || user?.google?.email || ''

  const [email, setEmail] = useState(walletEmail)
  const [codeSent, setCodeSent] = useState(false)
  const [code, setCode] = useState('')
  const [acceptTerms, setAcceptTerms] = useState(false)
  const [acceptPrivacy, setAcceptPrivacy] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (!email && walletEmail) setEmail(walletEmail)
  }, [email, walletEmail])

  const requestCode = async () => {
    setError(null)
    setNotice(null)
    const trimmed = email.trim()
    if (!trimmed.includes('@')) {
      setError('Escribe un correo electrónico válido.')
      return
    }

    setLoading(true)
    try {
      const response = await authFetch('/api/auth/academy-account/challenge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: trimmed }),
      })
      const body = (await response.json().catch(() => ({}))) as {
        error?: string
        alreadyRegistered?: boolean
      }

      if (!response.ok) {
        throw new Error(body.error || 'No se pudo enviar el código de verificación.')
      }

      if (body.alreadyRegistered) {
        setNotice('Tu cuenta ya existe. Actualizando tu sesión…')
        await onAccountReady()
        return
      }

      setCodeSent(true)
      setNotice('Te enviamos un código de 6 dígitos. Revisa también la carpeta de spam.')
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'No se pudo enviar el código de verificación.'
      )
    } finally {
      setLoading(false)
    }
  }

  const verifyCode = async () => {
    setError(null)
    setNotice(null)
    setLoading(true)
    try {
      const identity = getWalletIdentity(user, providerId)
      const response = await authFetch('/api/auth/academy-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          code: code.trim(),
          consentToTerms: acceptTerms,
          consentToPrivacy: acceptPrivacy,
          authProvider: identity?.authProvider,
          authProviderId: identity?.authProviderId,
        }),
      })
      const body = (await response.json().catch(() => ({}))) as {
        error?: string
        code?: string
      }

      if (!response.ok) {
        if (
          body.code === 'INVALID_EMAIL_CODE' ||
          body.code === 'CONSENT_REQUIRED' ||
          response.status === 409
        ) {
          setCodeSent(false)
          setCode('')
        }
        throw new Error(body.error || 'No se pudo crear la cuenta. Intenta de nuevo.')
      }

      await onAccountReady()
    } catch (verifyError) {
      setError(
        verifyError instanceof Error
          ? verifyError.message
          : 'No se pudo crear la cuenta. Intenta de nuevo.'
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-4 text-left">
      <div className="flex items-start gap-2 rounded-xl border border-amber-400/30 bg-amber-500/10 p-4">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-semibold text-amber-100">
            Tu wallet no está vinculada a una cuenta
          </p>
          <p className="text-xs leading-relaxed text-amber-100/90">
            Crea tu cuenta de Academia aquí mismo. Solo necesitamos tu correo
            verificado y aceptar términos; no hay formulario clínico, MNS ni
            pasos adicionales.
          </p>
        </div>
      </div>

      {!codeSent ? (
        <div className="space-y-3">
          <label className="block space-y-1.5 text-xs text-muted-foreground">
            <span>Correo electrónico</span>
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="tu@correo.com"
              autoComplete="email"
              className={inputClass}
            />
          </label>

          {error ? <p className="text-xs text-red-300">{error}</p> : null}
          {notice ? <p className="text-xs text-green-300">{notice}</p> : null}

          <CTAButton
            type="button"
            className="w-full gap-2"
            disabled={loading || !email.trim()}
            onClick={() => void requestCode()}
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Mail className="h-4 w-4" />
            )}
            Enviar código de verificación
          </CTAButton>

          <p className="text-[11px] leading-relaxed text-muted-foreground">
            Tu correo debe pertenecer a la misma persona que controla la wallet.
            Si ya tienes cuenta con otra wallet, usa «Entrar con otra cuenta».
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-xs leading-relaxed text-muted-foreground">
            Enviamos un código a <span className="font-medium text-foreground">{email}</span>.
            Vence en 5 minutos y solo puede usarse una vez.
          </p>

          <label className="block space-y-1.5 text-xs text-muted-foreground">
            <span>Código de 6 dígitos</span>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="000000"
              className={`${inputClass} tracking-[0.35em]`}
            />
          </label>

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
                href={`${SITE_URL.replace(/\/$/, '')}/terms`}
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
                href={`${SITE_URL.replace(/\/$/, '')}/privacy`}
                target="_blank"
                rel="noreferrer"
                className="underline underline-offset-2"
              >
                política de privacidad
              </a>
              .
            </span>
          </label>

          {error ? <p className="text-xs text-red-300">{error}</p> : null}
          {notice ? <p className="text-xs text-green-300">{notice}</p> : null}

          <CTAButton
            type="button"
            className="w-full gap-2"
            disabled={loading || code.length < 6 || !acceptTerms || !acceptPrivacy}
            onClick={() => void verifyCode()}
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Crear cuenta y continuar
          </CTAButton>

          <button
            type="button"
            disabled={loading}
            onClick={() => {
              setCodeSent(false)
              setCode('')
              setError(null)
              setNotice(null)
            }}
            className="w-full text-xs text-mauve-300 underline-offset-2 hover:underline disabled:opacity-40"
          >
            Usar otro correo
          </button>
        </div>
      )}
    </div>
  )
}
