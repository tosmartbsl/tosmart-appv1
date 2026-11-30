'use client'

import { useEffect } from 'react'
import useSWR from 'swr'
import { createClient } from '@/lib/supabase/client'

export type AppUser = { id: string; name: string; email: string; role: string }
type Profile = { full_name: string; role: string; is_active: boolean }

async function loadAppUser(): Promise<AppUser | null> {
  const supabase = createClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) return null

  const { data: profile, error } = await supabase
    .from('profiles')
    .select('full_name, role, is_active')
    .eq('user_id', user.id)
    .maybeSingle()

  if (error) throw error
  if (!profile || !(profile as Profile).is_active) {
    await supabase.auth.signOut()
    return null
  }

  const activeProfile = profile as Profile
  return {
    id: user.id,
    name: activeProfile.full_name || user.email?.split('@')[0] || 'Pengguna Tosmart',
    email: user.email || '',
    role: activeProfile.role,
  }
}

export function useAppUser() {
  const { data: user, error, isLoading, mutate } = useSWR<AppUser | null>('tosmart:current-user', loadAppUser, {
    revalidateOnFocus: true,
    shouldRetryOnError: false,
  })

  useEffect(() => {
    const supabase = createClient()
    const { data: { subscription } } = supabase.auth.onAuthStateChange(() => {
      window.setTimeout(() => { void mutate() }, 0)
    })
    return () => subscription.unsubscribe()
  }, [mutate])

  return { user: user ?? null, error, isLoading, refreshUser: mutate }
}
