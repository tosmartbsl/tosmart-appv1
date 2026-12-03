import { redirect } from 'next/navigation'
import { SessionProvider } from '@/components/auth/session-provider'
import { getCurrentSession } from '@/lib/auth/server'

export default async function ProtectedLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const session = await getCurrentSession()
  if (!session) redirect('/login')

  return <SessionProvider user={session.user}>{children}</SessionProvider>
}
