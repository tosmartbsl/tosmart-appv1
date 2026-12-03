'use client'

import { useState } from 'react'
import { AppSidebar, Topbar } from './dashboard-shell'
import DashboardOverview from './dashboard-overview'
import { useAuthSession } from '@/components/auth/session-provider'

export default function DashboardPage() {
  const { user } = useAuthSession()
  const [menuOpen, setMenuOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)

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
