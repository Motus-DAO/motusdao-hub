'use client'

import { useEffect, useState } from 'react'
import { Loader2, Mail, ShieldCheck } from 'lucide-react'
import { CTAButton } from '@/components/ui/CTAButton'
import { authFetch } from '@/lib/auth/client'
import { SITE_URL } from '@/lib/constants'
import { getWalletIdentity, getWaapAuthEmail, useWallet } from '@/lib/wallet'

const inputClass =
  'w-full rounded-xl border border-border bg-background/60 px-3 py-2 text-sm text-foreground outline-none transition focus:border-primary/50 focus:ring-1 focus:ring-primary/30'

type SetupStage =
  | 'loading-provider'
  | 'email'
  | 'code'
  | 'verified-email'
  | 'link-required'
  | 'link-code'

type ProviderIdentityResponse = {
  providerEmail?: string | null
  providerEmailVerified?: boolean
  existingAccount?: boolean
}

/**
 * Shared minimal-account step for every authenticated wallet without a User.
 * Thirdweb can provide a server-verified email; WaaP and manual addresses use
 * the OTP flow. Linking an existing account always requires a fresh code for
 * that account, while creation can reuse provider evidence.
 */
export function AccountSetupForm({
  onAccountReady,
}: {
  onAccountReady: () => Promise<void> | void
}) {
  const { user, providerId } = useWallet()
  const walletEmail = getWaapAuthEmail(user) ?? ''

  const [stage, setStage] = useState<SetupStage>('loading-provider')
  const [email, setEmail] = useState(walletEmail)
  const [code, setCode] = useState('')
  const [linkEmail, setLinkEmail] = useState<string | null>(null)
  const [providerEmailVerified, setProviderEmailVerified] = useState(false)
  const [acceptTerms, setAcceptTerms] = useState(false)
  const [acceptPrivacy, setAcceptPrivacy] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (!email && walletEmail) setEmail(walletEmail)
  }, [email, walletEmail])

  useEffect(() => {
    const controller = new AbortController()
    let active = true

    const resolveProvider = async () => {
      try {
        const response = await authFetch('/api/auth/academy-account', {
          cache: 'no-store',
          signal: controller.signal,
        })
        if (!response.ok) {
          if (active) setStage('email')
          return
        }
        const body = (await response.json().catch(() => ({}))) as ProviderIdentityResponse
        if (!active) return

        if (body.providerEmailVerified && body.providerEmail) {
          setEmail(body.providerEmail)
          setProviderEmailVerified(true)
          if (body.existingAccount) {
            setLinkEmail(body.providerEmail)
            setStage('link-required')
          } else {
            setStage('verified-email')
          }
          return
        }
        setProviderEmailVerified(false)
        setStage('email')
      } catch {
        if (active) setStage('email')
      }
    }

    void resolveProvider()
    return () => {
      active = false
      controller.abort()
    }
  }, [])

  const identity = getWalletIdentity(user, providerId)

  const createAccountBody = (payload: {
    email: string
    code?: string
    mode?: 'create'
  }) => ({
    ...payload,
    mode: payload.mode ?? 'create',
    consentToTerms: acceptTerms,
    consentToPrivacy: acceptPrivacy,
    authProvider: identity?.authProvider,
    authProviderId: identity?.authProviderId,
  })

  const handleChallengeError = (status: number, body: { error?: string; code?: string }) => {
    if (body.code === 'EMAIL_IN_USE') {
      setLinkEmail(email.trim())
      setStage('link-required')
      setCode('')
      setError(null)
      setNotice(null)
      return
    }
    if (status === 409 || body.code === 'EMAIL_CODE_REQUIRED') {
      setError(body.error || 'No se pudo continuar. Intenta de nuevo.')
      return
    }
    setError(body.error || 'No se pudo continuar. Intenta de nuevo.')
  }

  const requestCreateCode = async () => {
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
        body: JSON.stringify({ mode: 'create', email: trimmed }),
      })
      const body = (await response.json().catch(() => ({}))) as {
        error?: string
        code?: string
        alreadyRegistered?: boolean
      }

      if (!response.ok) {
        if (body.code === 'EMAIL_IN_USE') {
          setLinkEmail(trimmed)
          setStage('link-required')
          setCode('')
          setError(null)
          setNotice(null)
          return
        }
        handleChallengeError(response.status, body)
        return
      }

      if (body.alreadyRegistered) {
        setNotice('Tu cuenta ya existe. Actualizando tu sesión…')
        await onAccountReady()
        return
      }

      setStage('code')
      setCode('')
      setNotice('Te enviamos un código de 6 dígitos.')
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

  const requestLinkCode = async () => {
    setError(null)
    setNotice(null)
    const target = (linkEmail ?? email).trim()
    if (!target.includes('@')) {
      setError('Escribe un correo electrónico válido.')
      return
    }

    setLoading(true)
    try {
      const response = await authFetch('/api/auth/academy-account/challenge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'link', email: target }),
      })
      const body = (await response.json().catch(() => ({}))) as { error?: string; code?: string }
      if (!response.ok) {
        throw new Error(body.error || 'No se pudo enviar el código de vinculación.')
      }
      setLinkEmail(target)
      setStage('link-code')
      setCode('')
      setNotice('Te enviamos un código para vincular esta sesión a tu cuenta.')
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'No se pudo enviar el código de vinculación.'
      )
    } finally {
      setLoading(false)
    }
  }

  const finishWithEmail = async (response: Response, body: { error?: string; code?: string }) => {
    if (!response.ok) {
      if (body.code === 'EMAIL_IN_USE') {
        setLinkEmail(email.trim())
        setStage('link-required')
        setCode('')
        setError(null)
        setNotice(null)
        return
      }
      if (body.code === 'EMAIL_CODE_REQUIRED') {
        setStage('email')
        setCode('')
        setError('Confirma tu correo con un código.')
        return
      }
      if (body.code === 'INVALID_EMAIL_CODE') {
        setCode('')
        setError(body.error || 'Código inválido o expirado. Solicita uno nuevo.')
        return
      }
      setError(body.error || 'No se pudo crear la cuenta. Intenta de nuevo.')
      return
    }

    await onAccountReady()
  }

  const createWithVerifiedEmail = async () => {
    setError(null)
    setNotice(null)
    if (!acceptTerms || !acceptPrivacy) {
      setError('Acepta los términos y la política de privacidad para continuar.')
      return
    }

    setLoading(true)
    try {
      const response = await authFetch('/api/auth/academy-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(createAccountBody({ email: email.trim() })),
      })
      const body = (await response.json().catch(() => ({}))) as { error?: string; code?: string }
      await finishWithEmail(response, body)
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'No se pudo crear la cuenta. Intenta de nuevo.'
      )
    } finally {
      setLoading(false)
    }
  }

  const verifyCreateCode = async () => {
    setError(null)
    setNotice(null)
    setLoading(true)
    try {
      const response = await authFetch('/api/auth/academy-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          createAccountBody({ email: email.trim(), code: code.trim(), mode: 'create' })
        ),
      })
      const body = (await response.json().catch(() => ({}))) as { error?: string; code?: string }
      await finishWithEmail(response, body)
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'No se pudo crear la cuenta. Intenta de nuevo.'
      )
    } finally {
      setLoading(false)
    }
  }

  const linkWithVerifiedProvider = async () => {
    setError(null)
    setNotice(null)
    const target = (linkEmail ?? email).trim()
    setLoading(true)
    try {
      const response = await authFetch('/api/auth/academy-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'link', email: target }),
      })
      const body = (await response.json().catch(() => ({}))) as { error?: string; code?: string }
      if (!response.ok) {
        throw new Error(body.error || 'No se pudo vincular la cuenta. Intenta de nuevo.')
      }
      await onAccountReady()
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'No se pudo vincular la cuenta. Intenta de nuevo.'
      )
    } finally {
      setLoading(false)
    }
  }

  const verifyLinkCode = async () => {
    setError(null)
    setNotice(null)
    const target = (linkEmail ?? email).trim()
    setLoading(true)
    try {
      const response = await authFetch('/api/auth/academy-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'link', email: target, code: code.trim() }),
      })
      const body = (await response.json().catch(() => ({}))) as { error?: string; code?: string }
      if (!response.ok) {
        if (body.code === 'INVALID_EMAIL_CODE') {
          setCode('')
        }
        throw new Error(body.error || 'No se pudo vincular la cuenta. Intenta de nuevo.')
      }
      await onAccountReady()
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'No se pudo vincular la cuenta. Intenta de nuevo.'
      )
    } finally {
      setLoading(false)
    }
  }

  const resetToEmail = () => {
    setStage('email')
    setEmail('')
    setCode('')
    setLinkEmail(null)
    setProviderEmailVerified(false)
    setError(null)
    setNotice(null)
  }

  const consentFields = (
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
    </>
  )

  const useAnotherEmailButton = (
    <button
      type="button"
      disabled={loading}
      onClick={resetToEmail}
      className="w-full text-xs text-mauve-700 underline-offset-2 hover:underline disabled:opacity-40 dark:text-mauve-300"
    >
      Usar otro correo
    </button>
  )

  const codeField = (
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
  )

  return (
    <div className="space-y-4 text-left">
      {error ? <p className="text-xs text-red-400">{error}</p> : null}
      {notice ? <p className="text-xs text-emerald-400">{notice}</p> : null}

      {stage === 'loading-provider' ? (
        <div className="flex items-center gap-2 py-2 text-xs text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Comprobando correo…
        </div>
      ) : null}

      {stage === 'email' ? (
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
          <CTAButton
            type="button"
            className="w-full gap-2"
            disabled={loading || !email.trim()}
            onClick={() => void requestCreateCode()}
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Mail className="h-4 w-4" />
            )}
            Enviar código de verificación
          </CTAButton>
        </div>
      ) : null}

      {stage === 'verified-email' ? (
        <div className="space-y-3">
          <div className="rounded-xl border border-border bg-foreground/5 px-3 py-2.5">
            <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
              Correo verificado por tu proveedor
            </p>
            <p className="mt-1 break-all text-sm font-medium text-foreground">{email}</p>
          </div>
          {consentFields}
          <CTAButton
            type="button"
            className="w-full"
            disabled={loading || !acceptTerms || !acceptPrivacy}
            onClick={() => void createWithVerifiedEmail()}
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Crear cuenta y continuar
          </CTAButton>
          {useAnotherEmailButton}
        </div>
      ) : null}

      {stage === 'code' ? (
        <div className="space-y-3">
          <p className="text-xs leading-relaxed text-muted-foreground">
            Enviamos un código a <span className="font-medium text-foreground">{email}</span>.
            Vence en 5 minutos y solo puede usarse una vez.
          </p>
          {codeField}
          {consentFields}
          <CTAButton
            type="button"
            className="w-full"
            disabled={loading || code.length < 6 || !acceptTerms || !acceptPrivacy}
            onClick={() => void verifyCreateCode()}
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Crear cuenta y continuar
          </CTAButton>
          {useAnotherEmailButton}
        </div>
      ) : null}

      {stage === 'link-required' ? (
        <div className="space-y-3">
          <div className="rounded-xl border border-border bg-foreground/5 px-3 py-3">
            <p className="text-sm font-medium text-foreground">
              Este correo ya tiene una cuenta.
            </p>
            <p className="mt-1 break-all text-xs leading-relaxed text-muted-foreground">
              {linkEmail ?? email}
            </p>
            {providerEmailVerified ? (
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                Ya verificamos este correo con tu proveedor. Vincula esta wallet nueva y
                continúa sin pedir otro código.
              </p>
            ) : null}
          </div>
          <CTAButton
            type="button"
            className="w-full"
            disabled={loading}
            onClick={() =>
              void (providerEmailVerified ? linkWithVerifiedProvider() : requestLinkCode())
            }
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {providerEmailVerified
              ? 'Vincular y continuar'
              : 'Vincular a la cuenta existente'}
          </CTAButton>
          {providerEmailVerified ? (
            <button
              type="button"
              disabled={loading}
              onClick={() => void requestLinkCode()}
              className="w-full text-xs text-mauve-700 underline-offset-2 hover:underline disabled:opacity-40 dark:text-mauve-300"
            >
              Prefiero recibir un código por correo
            </button>
          ) : null}
          {useAnotherEmailButton}
        </div>
      ) : null}

      {stage === 'link-code' ? (
        <div className="space-y-3">
          <p className="text-xs leading-relaxed text-muted-foreground">
            Enviamos un código a{' '}
            <span className="font-medium text-foreground">{linkEmail ?? email}</span> para
            vincular esta sesión a la cuenta existente.
          </p>
          {codeField}
          <CTAButton
            type="button"
            className="w-full"
            disabled={loading || code.length < 6}
            onClick={() => void verifyLinkCode()}
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Vincular cuenta y continuar
          </CTAButton>
          {useAnotherEmailButton}
        </div>
      ) : null}
    </div>
  )
}
