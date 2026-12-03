import { redirect } from 'next/navigation'
import { SessionProvider } from '@/components/auth/session-provider'
import { RoleAccessGuard } from '@/components/auth/role-access-guard'
import { getCurrentSession } from '@/lib/auth/server'

export default async function ProtectedLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const session = await getCurrentSession()
  if (!session) redirect('/login')

  return <SessionProvider user={session.user}><RoleAccessGuard>{children}</RoleAccessGuard></SessionProvider>
}
