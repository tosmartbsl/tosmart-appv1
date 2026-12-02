'use client'

import { createContext, useContext, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import type { ReactNode } from 'react'
import type { SessionUser } from '@/lib/auth/types'

type SessionContextValue = {
  user: SessionUser
  signOut: () => Promise<void>
}

const SessionContext = createContext<SessionContextValue | null>(null)

export function SessionProvider({
  user,
  children,
}: {
  user: SessionUser
  children: ReactNode
}) {
  const router = useRouter()

  const value = useMemo<SessionContextValue>(() => ({
    user,
    signOut: async () => {
      const response = await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
      })

      if (!response.ok) throw new Error('Unable to sign out.')
      router.replace('/login')
      router.refresh()
    },
  }), [router, user])

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}

export function useAuthSession(): SessionContextValue {
  const session = useContext(SessionContext)
  if (!session) throw new Error('useAuthSession must be used inside SessionProvider.')
  return session
}
