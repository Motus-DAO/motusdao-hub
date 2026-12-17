'use client'

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  AutoConnect,
  ThirdwebProvider,
  useActiveAccount,
  useActiveWallet,
  useActiveWalletChain,
  useConnect,
  useConnectModal,
  useDisconnect,
} from 'thirdweb/react'
import { EIP1193, getProfiles, inAppWallet, linkProfile } from 'thirdweb/wallets'
import { hasStoredPasskey } from 'thirdweb/wallets/in-app'
import type { Address } from 'viem'
import { WalletContextProvider } from '@/lib/wallet/WalletContext'
import { getThirdwebClientId, getThirdwebPasskeyDomain } from '@/lib/wallet/config'
import {
  createHubThirdwebClient,
  getThirdwebChain,
  getThirdwebConnectWallets,
  isThirdwebInAppWalletId,
} from '@/lib/wallet/providers/thirdweb'
import type { WalletInfo, WalletPasskeyState, WalletUser } from '@/lib/wallet/types'

function mapThirdwebUser(account: ReturnType<typeof useActiveAccount>): WalletUser | null {
  if (!account?.address) return null
  return {
    id: account.address,
    wallet: { address: account.address },
  }
}

function mapThirdwebWallet(
  wallet: ReturnType<typeof useActiveWallet>,
  chainId: number | undefined
): WalletInfo[] {
  const account = wallet?.getAccount()
  if (!account?.address) return []

  return [
    {
      address: account.address as Address,
      walletClientType: isThirdwebInAppWalletId(wallet?.id) ? 'thirdweb' : 'external',
      chainId: chainId ? String(chainId) : '42220',
      connected: true,
    },
  ]
}

interface ThirdwebWalletContextBridgeInnerProps {
  children: ReactNode
  setupError?: string | null
}

function ThirdwebWalletContextBridgeInner({
  children,
  setupError = null,
}: ThirdwebWalletContextBridgeInnerProps) {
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
  const authenticated = Boolean(account?.address)
  const chain = useActiveWalletChain()
  const { connect, isConnecting } = useConnectModal()
  const { connect: connectProgrammatic } = useConnect()
  const { disconnect } = useDisconnect()
  const [provider, setProvider] = useState<unknown | null>(null)
  const [isProviderReady, setIsProviderReady] = useState(false)
  const [storedPasskey, setStoredPasskey] = useState(false)
  const [linkedPasskey, setLinkedPasskey] = useState(false)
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
    const activeAddress = account?.address
    if (!client || !activeAddress || !isInAppWallet) {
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
  }, [account?.address, client, isInAppWallet])

  const mappedWallets = useMemo(
    () => mapThirdwebWallet(wallet, chain?.id ?? hubChain.id),
    [wallet, chain?.id, hubChain.id]
  )

  const login = useCallback(async () => {
    if (!client) {
      throw new Error(setupError ?? 'Thirdweb client is not configured')
    }
    const hasPasskey = await hasStoredPasskey(client).catch(() => storedPasskey)
    setStoredPasskey(hasPasskey)
    await connect({
      client,
      chain: hubChain,
      wallets: getThirdwebConnectWallets({ includePasskey: hasPasskey }),
      appMetadata,
    })
  }, [client, connect, hubChain, appMetadata, setupError, storedPasskey])

  const createPasskey = useCallback(async () => {
    if (!client) {
      throw new Error(setupError ?? 'Thirdweb client is not configured')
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
  }, [client, isInAppWallet, setupError])

  const signInWithPasskey = useCallback(async () => {
    if (!client) {
      throw new Error(setupError ?? 'Thirdweb client is not configured')
    }
    const passkeyWallet = inAppWallet({
      executionMode: { mode: 'EOA' },
      auth: {
        options: ['passkey'],
        passkeyDomain: getThirdwebPasskeyDomain(),
      },
    })
    const connected = await connectProgrammatic(async () => {
      await passkeyWallet.connect({
        client,
        chain: hubChain,
        strategy: 'passkey',
        type: 'sign-in',
      })
      return passkeyWallet
    })
    if (!connected) {
      throw new Error(
        'No se pudo iniciar sesión con passkey. Revisa que exista en este dispositivo o entra con Google o correo.'
      )
    }
    setStoredPasskey(true)
  }, [client, connectProgrammatic, hubChain, setupError])

  const refreshPasskey = useCallback(async () => {
    if (!client) {
      setStoredPasskey(false)
      setLinkedPasskey(false)
      return
    }
    const hasStored = await hasStoredPasskey(client).catch(() => false)
    setStoredPasskey(hasStored)
    if (authenticated && isInAppWallet) {
      const profiles = await getProfiles({ client }).catch(() => null)
      setLinkedPasskey(
        Boolean(profiles?.some((profile) => profile.type === 'passkey'))
      )
    } else {
      setLinkedPasskey(false)
    }
  }, [authenticated, client, isInAppWallet])

  const logout = useCallback(async () => {
    if (wallet) {
      await disconnect(wallet)
    }
  }, [disconnect, wallet])

  useEffect(() => {
    if (!client || !wallet) {
      setProvider(null)
      setIsProviderReady(false)
      return
    }

    try {
      const eip1193 = EIP1193.toProvider({
        wallet,
        client,
        chain: chain ?? hubChain,
      })
      setProvider(eip1193)
      setIsProviderReady(Boolean(account?.address))
    } catch {
      setProvider(null)
      setIsProviderReady(false)
    }
  }, [account?.address, chain, client, hubChain, wallet])

  const ready = Boolean(clientId) && !isConnecting
  const passkey = useMemo<WalletPasskeyState>(
    () => ({
      available: storedPasskey,
      isInApp: isInAppWallet,
      canCreate:
        authenticated && isInAppWallet && !storedPasskey && !linkedPasskey,
      signIn: signInWithPasskey,
      create: createPasskey,
      refresh: refreshPasskey,
    }),
    [
      authenticated,
      createPasskey,
      isInAppWallet,
      linkedPasskey,
      refreshPasskey,
      signInWithPasskey,
      storedPasskey,
    ]
  )

  return (
    <>
      {client ? (
        <AutoConnect client={client} wallets={connectWallets} appMetadata={appMetadata} />
      ) : null}
      <WalletContextProvider
        value={{
          configuredProvider: 'thirdweb',
          ready,
          authenticated,
          user: mapThirdwebUser(account),
          login,
          logout,
          requestSharedEmail: async () => null,
          wallets: mappedWallets,
          provider,
          isProviderReady,
          emailLogin: {
            sendCode: async () => {
              await login()
            },
            loginWithCode: async () => {
              throw new Error('Thirdweb uses embedded login; enter the code in the connect modal')
            },
          },
          passkey,
          setupError,
        }}
      >
        {children}
      </WalletContextProvider>
    </>
  )
}

interface ThirdwebWalletContextBridgeProps {
  children: ReactNode
  setupError?: string | null
}

export function ThirdwebWalletContextBridge({
  children,
  setupError = null,
}: ThirdwebWalletContextBridgeProps) {
  return (
    <ThirdwebProvider>
      <ThirdwebWalletContextBridgeInner setupError={setupError}>
        {children}
      </ThirdwebWalletContextBridgeInner>
    </ThirdwebProvider>
  )
}