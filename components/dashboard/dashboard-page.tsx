'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { AppSidebar, Topbar } from './dashboard-shell'
import DashboardOverview from './dashboard-overview'
import { useAppUser } from '@/lib/auth/use-app-user'
import { hasFeatureAccess } from '@/lib/auth/permissions'

export default function DashboardPage() {
  const { user, isLoading } = useAppUser()
  const [menuOpen, setMenuOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const router = useRouter()
  const canViewDashboard = Boolean(user && hasFeatureAccess(user.role, 'dashboard'))

  useEffect(() => {
    if (!isLoading && !user) router.replace('/login')
    else if (user && !canViewDashboard) router.replace('/orders')
  }, [isLoading, user, canViewDashboard, router])

  if (isLoading || !user || !canViewDashboard) {
    return (
      <div className="app-loading">
        <Image src="/tosmart-full.png" alt="" width={115} height={38} className="loading-logo" />
        <span>Menyiapkan Tosmart…</span>
      </div>
    )
  }

  return (
    <div className={`dashboard-app${sidebarCollapsed ? ' sidebar-collapsed' : ''}`}>
      <AppSidebar
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        user={user}
        collapsed={sidebarCollapsed}
        onToggle={() => setSidebarCollapsed((current) => !current)}
      />
      <div className="app-main">
        <Topbar user={user} onMenu={() => setMenuOpen(true)} />
        <DashboardOverview user={user} />
      </div>
    </div>
  )
}
