'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Fingerprint, Loader2, Trash2 } from 'lucide-react'
import { getProfiles, unlinkProfile, type Profile } from 'thirdweb/wallets'
import { GlassCard } from '@/components/ui/GlassCard'
import { CTAButton } from '@/components/ui/CTAButton'
import { useWalletContext } from '@/lib/wallet/WalletContext'
import { getThirdwebClientId } from '@/lib/wallet/config'
import { createHubThirdwebClient } from '@/lib/wallet/providers/thirdweb'

const PASSKEY_CREDENTIAL_ID_PREFIX = 'passkey-credential-id-'

export function PasskeyManagerPanel() {
  const { passkey } = useWalletContext()
  const clientId = getThirdwebClientId()
  const client = useMemo(
    () => (clientId ? createHubThirdwebClient(clientId) : null),
    [clientId]
  )
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const loadProfiles = useCallback(async () => {
    if (!client || !passkey.isInApp) {
      setProfiles([])
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      setProfiles(await getProfiles({ client }))
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : 'No se pudieron cargar los métodos de acceso.'
      )
    } finally {
      setLoading(false)
    }
  }, [client, passkey.isInApp])

  useEffect(() => {
    setError(null)
    setNotice(null)
    void loadProfiles()
  }, [loadProfiles])

  if (!passkey.isInApp) return null

  const passkeyProfiles = profiles.filter((profile) => profile.type === 'passkey')
  const canRemove = profiles.length > 1

  const handleAdd = async () => {
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await passkey.create()
      setNotice('Passkey activado en este dispositivo.')
      await loadProfiles()
    } catch (createError) {
      setError(
        createError instanceof Error
          ? createError.message
          : 'No se pudo crear el passkey. Intenta de nuevo.'
      )
    } finally {
      setBusy(false)
    }
  }

  const handleRemove = async (profile: Profile) => {
    if (!client || !canRemove) return
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await unlinkProfile({ client, profileToUnlink: profile })
      const remainingPasskeys = profiles.filter(
        (candidate) =>
          candidate !== profile && candidate.type === 'passkey'
      )
      if (remainingPasskeys.length === 0) {
        try {
          window.localStorage.removeItem(`${PASSKEY_CREDENTIAL_ID_PREFIX}${clientId}`)
        } catch {
          // ignore storage failures; the server profile was already removed
        }
      }
      setNotice('Passkey eliminado.')
      await loadProfiles()
      await passkey.refresh()
    } catch (removeError) {
      setError(
        removeError instanceof Error
          ? removeError.message
          : 'No se pudo eliminar el passkey. Intenta de nuevo.'
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <GlassCard className="p-6 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 font-heading text-xl font-semibold text-foreground">
            <Fingerprint className="h-5 w-5 text-muted-foreground" aria-hidden />
            Passkeys
          </h2>
          <p className="mt-1 max-w-xl text-sm leading-relaxed text-muted-foreground">
            Face ID o Touch ID para entrar más rápido. Google o correo siguen disponibles
            como acceso y recuperación.
          </p>
        </div>
        <span className="shrink-0 rounded-full border border-border px-2.5 py-1 text-[11px] text-muted-foreground">
          {passkeyProfiles.length}
        </span>
      </div>

      {loading ? (
        <p className="mt-4 flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Cargando métodos de acceso…
        </p>
      ) : (
        <>
          {passkeyProfiles.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">
              Aún no tienes un passkey vinculado.
            </p>
          ) : (
            <ul className="mt-4 space-y-2">
              {passkeyProfiles.map((profile, index) => (
                <li
                  key={profile.details.id ?? index}
                  className="flex flex-col gap-3 rounded-xl border border-border bg-background/40 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground">
                      Passkey {index + 1}
                    </p>
                    {profile.details.id ? (
                      <p className="mt-0.5 break-all font-mono text-[11px] text-muted-foreground">
                        {profile.details.id.slice(0, 18)}…
                      </p>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    disabled={busy || !canRemove}
                    onClick={() => void handleRemove(profile)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-red-300 transition hover:bg-red-500/10 disabled:opacity-40"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden />
                    Eliminar
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
            <CTAButton
              type="button"
              size="sm"
              className="gap-2"
              disabled={busy}
              onClick={() => void handleAdd()}
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Fingerprint className="h-4 w-4" />
              )}
              Añadir passkey en este dispositivo
            </CTAButton>
            {!canRemove && passkeyProfiles.length > 0 ? (
              <p className="text-xs text-muted-foreground">
                No puedes eliminar tu único método de acceso.
              </p>
            ) : null}
          </div>

          {notice ? (
            <p className="mt-3 text-xs text-emerald-400" role="status">
              {notice}
            </p>
          ) : null}
          {error ? (
            <p className="mt-3 text-xs text-red-400" role="alert">
              {error}
            </p>
          ) : null}
        </>
      )}
    </GlassCard>
  )
}
