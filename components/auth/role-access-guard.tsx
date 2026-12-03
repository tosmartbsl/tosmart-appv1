'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useAuthSession } from '@/components/auth/session-provider'
import { getRoleHomePath, roleCanAccessRoute } from '@/lib/auth/role-permissions'

export function RoleAccessGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const { user } = useAuthSession()

  if (roleCanAccessRoute(user.role, pathname)) return children

  const homePath = getRoleHomePath(user.role)
  return (
    <main className="dashboard-content role-access-denied" role="alert">
      <section className="panel">
        <p className="breadcrumb">AKSES TERBATAS</p>
        <h1>Akses ke halaman ini tidak tersedia</h1>
        <p>Peran akunmu tidak memiliki izin untuk membuka modul ini.</p>
        <Link className="export-button" href={homePath}>Kembali ke halaman yang diizinkan</Link>
      </section>
    </main>
  )
}
