'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import {
  AutoConnect,
  ThirdwebProvider,
  useActiveAccount,
  useActiveWallet,
  useConnectModal,
  useDisconnect,
} from 'thirdweb/react'
import { EIP1193, getProfiles, linkProfile } from 'thirdweb/wallets'
import { hasStoredPasskey } from 'thirdweb/wallets/in-app'
import type { Address } from 'viem'
import {
  createHubThirdwebClient,
  getThirdwebChain,
  getThirdwebConnectWallets,
  isThirdwebInAppWalletId,
} from '@/lib/wallet/providers/thirdweb'
import { getThirdwebClientId, isThirdwebFallbackEnabled } from '@/lib/wallet/config'
import type { WalletPasskeyState } from '@/lib/wallet/types'

const SESSION_FLAG = 'motus_wallet_connect_thirdweb_fallback'

export type ThirdwebFallbackContextValue = {
  enabled: boolean
  isActive: boolean
  address: Address | null
  eip1193Provider: unknown | null
  connectWithThirdweb: () => Promise<void>
  clearThirdwebFallback: () => Promise<void>
  passkey: WalletPasskeyState
}

const disabledValue: ThirdwebFallbackContextValue = {
  enabled: false,
  isActive: false,
  address: null,
  eip1193Provider: null,
  connectWithThirdweb: async () => {},
  clearThirdwebFallback: async () => {},
  passkey: {
    available: false,
    canCreate: false,
    create: async () => {},
  },
}

const ThirdwebFallbackContext = createContext<ThirdwebFallbackContextValue>(disabledValue)

export function useThirdwebFallback(): ThirdwebFallbackContextValue {
  return useContext(ThirdwebFallbackContext)
}

function readSessionFlag(): boolean {
  if (typeof window === 'undefined') return false
  return sessionStorage.getItem(SESSION_FLAG) === '1'
}

function writeSessionFlag(active: boolean) {
  if (typeof window === 'undefined') return
  if (active) sessionStorage.setItem(SESSION_FLAG, '1')
  else sessionStorage.removeItem(SESSION_FLAG)
}

function ThirdwebFallbackController({ children }: { children: ReactNode }) {
  const clientId = getThirdwebClientId()
  const client = useMemo(
    () => (clientId ? createHubThirdwebClient(clientId) : null),
    [clientId]
  )
  const hubChain = useMemo(() => getThirdwebChain(), [])
  const appMetadata = useMemo(
    () => ({
      name: 'MotusDAO Hub',
      url: typeof window !== 'undefined' ? window.location.origin : undefined,
    }),
    []
  )
  const account = useActiveAccount()
  const wallet = useActiveWallet()
  const { connect } = useConnectModal()
  const { disconnect } = useDisconnect()
  const [provider, setProvider] = useState<unknown | null>(null)
  const [flagged, setFlagged] = useState(false)
  const [storedPasskey, setStoredPasskey] = useState(false)
  const [linkedPasskey, setLinkedPasskey] = useState(false)

  const address = (account?.address ?? null) as Address | null
  const isActive = flagged && Boolean(address)
  const isInAppWallet = isThirdwebInAppWalletId(wallet?.id)
  const connectWallets = useMemo(
    () => (client ? getThirdwebConnectWallets({ includePasskey: storedPasskey }) : []),
    [client, storedPasskey]
  )

  useEffect(() => {
    if (!client) {
      setStoredPasskey(false)
      return
    }
    let cancelled = false
    void hasStoredPasskey(client)
      .then((has) => {
        if (!cancelled) setStoredPasskey(has)
      })
      .catch(() => {
        if (!cancelled) setStoredPasskey(false)
      })
    return () => {
      cancelled = true
    }
  }, [client])

  useEffect(() => {
    if (!client || !isActive || !isInAppWallet) {
      setLinkedPasskey(false)
      return
    }
    let cancelled = false
    void getProfiles({ client })
      .then((profiles) => {
        if (!cancelled) {
          setLinkedPasskey(profiles.some((profile) => profile.type === 'passkey'))
        }
      })
      .catch(() => {
        if (!cancelled) setLinkedPasskey(false)
      })
    return () => {
      cancelled = true
    }
  }, [client, isActive, isInAppWallet, address])

  useEffect(() => {
    setFlagged(readSessionFlag())
  }, [])

  useEffect(() => {
    if (address && readSessionFlag()) {
      setFlagged(true)
    }
  }, [address])

  useEffect(() => {
    if (!wallet || !isActive || !client) {
      setProvider(null)
      return
    }
    let cancelled = false
    void (async () => {
      try {
        const eip = EIP1193.toProvider({
          wallet,
          chain: hubChain,
          client,
        })
        if (!cancelled) setProvider(eip)
      } catch {
        if (!cancelled) setProvider(null)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [wallet, hubChain, client, isActive])

  const connectWithThirdweb = useCallback(async () => {
    if (!client) {
      throw new Error('Thirdweb no está configurado (falta NEXT_PUBLIC_THIRDWEB_CLIENT_ID)')
    }

    // Re-check on every open so a passkey created in another tab/device (or
    // removed from this browser) is reflected in the connect modal.
    const hasPasskey = await hasStoredPasskey(client).catch(() => storedPasskey)
    setStoredPasskey(hasPasskey)

    await connect({
      client,
      chain: hubChain,
      wallets: getThirdwebConnectWallets({ includePasskey: hasPasskey }),
      appMetadata,
    })
    writeSessionFlag(true)
    setFlagged(true)
  }, [client, connect, hubChain, appMetadata, storedPasskey])

  const createPasskey = useCallback(async () => {
    if (!client) {
      throw new Error('Thirdweb no está configurado (falta NEXT_PUBLIC_THIRDWEB_CLIENT_ID)')
    }
    if (!isInAppWallet) {
      throw new Error('El passkey solo está disponible para la wallet integrada de Thirdweb.')
    }
    await linkProfile({
      client,
      strategy: 'passkey',
      type: 'sign-up',
    })
    setStoredPasskey(true)
    setLinkedPasskey(true)
  }, [client, isInAppWallet])

  const clearThirdwebFallback = useCallback(async () => {
    writeSessionFlag(false)
    setFlagged(false)
    setProvider(null)
    if (wallet) await disconnect(wallet)
  }, [disconnect, wallet])

  const passkey = useMemo<WalletPasskeyState>(
    () => ({
      available: storedPasskey,
      canCreate: isActive && isInAppWallet && !storedPasskey && !linkedPasskey,
      create: createPasskey,
    }),
    [createPasskey, isActive, isInAppWallet, storedPasskey, linkedPasskey]
  )

  const value = useMemo<ThirdwebFallbackContextValue>(
    () => ({
      enabled: true,
      isActive,
      address,
      eip1193Provider: provider,
      connectWithThirdweb,
      clearThirdwebFallback,
      passkey,
    }),
    [address, clearThirdwebFallback, connectWithThirdweb, isActive, passkey, provider]
  )

  return (
    <ThirdwebFallbackContext.Provider value={value}>
      {/* Reconnect the fallback wallet after a full-page return such as Stripe Checkout. */}
      {client && flagged ? (
        <AutoConnect
          client={client}
          wallets={connectWallets}
          appMetadata={appMetadata}
        />
      ) : null}
      {children}
    </ThirdwebFallbackContext.Provider>
  )
}

export function ThirdwebFallbackShell({ children }: { children: ReactNode }) {
  if (!isThirdwebFallbackEnabled()) {
    return (
      <ThirdwebFallbackContext.Provider value={disabledValue}>
        {children}
      </ThirdwebFallbackContext.Provider>
    )
  }

  return (
    <ThirdwebProvider>
      <ThirdwebFallbackController>{children}</ThirdwebFallbackController>
    </ThirdwebProvider>
  )
}