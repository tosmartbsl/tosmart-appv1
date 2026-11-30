'use client'

import { FormEvent, useEffect, useMemo, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import useSWR from 'swr'
import { Check, ChevronRight, Mail, Plus, Search, ShieldCheck, Trash2, UserPlus, Users, X } from 'lucide-react'
import { AppSidebar, Topbar } from './dashboard-shell'
import { useAppUser } from '@/lib/auth/use-app-user'
import { hasFeatureAccess } from '@/lib/auth/permissions'

type ManagedAccount = { id: string; name: string; email: string; role: string; active: boolean }
type AccountFilter = 'Semua status' | 'Aktif' | 'Nonaktif'

const roles = ['Super Admin', 'Admin', 'Manajer', 'Kasir', 'Barista']

async function loadAccounts(url: string): Promise<ManagedAccount[]> {
  const response = await fetch(url, { cache: 'no-store' })
  const result = await response.json().catch(() => ({})) as { accounts?: { user_id: string; full_name: string; email: string; role: string; is_active: boolean }[]; error?: string }
  if (!response.ok) throw new Error(result.error || 'Daftar akun tidak dapat dimuat.')
  return (result.accounts || []).map(account => ({ id: account.user_id, name: account.full_name, email: account.email, role: account.role, active: account.is_active }))
}


export default function UserManagementWorkspace() {
  const router = useRouter()
  const { user, isLoading: authLoading } = useAppUser()
  const [menuOpen, setMenuOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<AccountFilter>('Semua status')
  const [formOpen, setFormOpen] = useState(false)
  const [notice, setNotice] = useState('')
  const [form, setForm] = useState({ name: '', email: '', role: 'Kasir' })

  useEffect(() => {
    if (!authLoading && !user) router.replace('/login')
  }, [authLoading, user, router])

  const canManageUsers = Boolean(user && hasFeatureAccess(user.role, 'users', 'all'))
  const { data: loadedAccounts, mutate: refreshAccounts, error: accountsError, isLoading: accountsLoading } = useSWR(
    canManageUsers ? '/api/users' : null,
    loadAccounts,
    { shouldRetryOnError: false },
  )
  const accounts = loadedAccounts || []

  useEffect(() => {
    if (!notice) return
    const timeout = window.setTimeout(() => setNotice(''), 2800)
    return () => window.clearTimeout(timeout)
  }, [notice])

  useEffect(() => {
    if (!formOpen) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setFormOpen(false)
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [formOpen])

  const visibleAccounts = useMemo(() => accounts.filter(account => {
    const matchesQuery = `${account.name} ${account.email} ${account.role}`.toLowerCase().includes(query.toLowerCase())
    const matchesStatus = filter === 'Semua status' || (filter === 'Aktif' ? account.active : !account.active)
    return matchesQuery && matchesStatus
  }), [accounts, filter, query])
  const activeCount = accounts.filter(account => account.active).length
  const adminCount = accounts.filter(account => account.role === 'Super Admin' || account.role === 'Admin').length

  const registerAccount = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const name = form.name.trim()
    const email = form.email.trim().toLowerCase()
    if (!name || !email) return
    const response = await fetch('/api/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, role: form.role }),
    })
    const result = await response.json().catch(() => ({})) as { error?: string }
    if (!response.ok) {
      setNotice(result.error || 'Undangan tidak dapat dikirim.')
      return
    }
    await refreshAccounts()
    setForm({ name: '', email: '', role: 'Kasir' })
    setFormOpen(false)
    setNotice('Undangan akun berhasil dikirim melalui email.')
  }

  const updateRole = async (id: string, role: string) => {
    const response = await fetch('/api/users', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId: id, role }) })
    if (!response.ok) {
      setNotice('Role akun tidak dapat diperbarui.')
      return
    }
    await refreshAccounts()
    setNotice('Hak akses akun berhasil diperbarui.')
  }

  const toggleActive = async (account: ManagedAccount) => {
    if (account.id === user?.id) return
    const response = await fetch('/api/users', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId: account.id, isActive: !account.active }) })
    if (!response.ok) {
      setNotice('Status akun tidak dapat diperbarui.')
      return
    }
    await refreshAccounts()
    setNotice(account.active ? 'Akun dinonaktifkan.' : 'Akun diaktifkan kembali.')
  }

  const removeAccount = async (account: ManagedAccount) => {
    if (account.id === user?.id) return
    if (!window.confirm(`Hapus akun ${account.name}? Pengguna tidak dapat masuk setelah akun dihapus.`)) return
    const response = await fetch(`/api/users?userId=${encodeURIComponent(account.id)}`, { method: 'DELETE' })
    if (!response.ok) {
      setNotice('Akun tidak dapat dihapus.')
      return
    }
    await refreshAccounts()
    setNotice('Akun pengguna berhasil dihapus.')
  }

  if (authLoading || !user) {
    return <div className="app-loading"><Image src="/tosmart-full.png" alt="" width={115} height={38} className="loading-logo"/><span>Menyiapkan Tosmart…</span></div>
  }

  return (
    <div className={`dashboard-app${sidebarCollapsed ? ' sidebar-collapsed' : ''}`}>
      <AppSidebar open={menuOpen} onClose={() => setMenuOpen(false)} user={user} collapsed={sidebarCollapsed} onToggle={() => setSidebarCollapsed(current => !current)}/>
      <div className="app-main">
        <Topbar user={user} onMenu={() => setMenuOpen(true)}/>
        <main className="dashboard-content phase-content user-admin-content">
          <div className="dashboard-heading phase-heading">
            <div>
              <div className="breadcrumb"><Link href="/dashboard">AKUN & AKSES</Link><ChevronRight size={13}/><span>MANAJEMEN PENGGUNA</span></div>
              <h1>Manajemen pengguna</h1>
              <p>Atur akun tim toko dan peran yang dapat mereka akses.</p>
            </div>
            {canManageUsers && <button className="export-button" onClick={() => setFormOpen(true)}><UserPlus size={15}/> Tambah pengguna</button>}
          </div>

          {!canManageUsers ? (
            <section className="panel users-access-denied" role="alert">
              <ShieldCheck size={23}/>
              <div><h2>Akses khusus Super Admin</h2><p>Gunakan akun Super Admin untuk mengelola daftar pengguna.</p></div>
              <Link href="/dashboard">Kembali ke dashboard</Link>
            </section>
          ) : (
            <>
              <div className="users-demo-notice" role="note"><ShieldCheck size={17}/><p><b>Undangan akun tersimpan aman.</b> Perubahan role, status, dan penghapusan akun diproses lewat server dan dibatasi untuk Super Admin.</p></div>
              {accountsError && <p className="auth-error" role="alert">Daftar akun tidak dapat dimuat. Muat ulang halaman untuk mencoba kembali.</p>}
              {accountsLoading && <p role="status">Memuat daftar akun…</p>}
              <section className="users-metrics" aria-label="Ringkasan akun">
                <article><span className="users-metric-icon"><Users size={17}/></span><small>Total akun</small><strong>{accounts.length}</strong><span>akun terdaftar</span></article>
                <article><span className="users-metric-icon users-metric-active"><Check size={17}/></span><small>Akun aktif</small><strong>{activeCount}</strong><span>dapat digunakan</span></article>
                <article><span className="users-metric-icon users-metric-admin"><ShieldCheck size={17}/></span><small>Akun berakses admin</small><strong>{adminCount}</strong><span>akses pengelolaan</span></article>
                <article><span className="users-metric-icon users-metric-inactive"><X size={17}/></span><small>Nonaktif</small><strong>{accounts.length - activeCount}</strong><span>akses dijeda</span></article>
              </section>

              <section className="panel users-table-panel" aria-labelledby="users-list-title">
                <div className="users-panel-heading"><div><h2 id="users-list-title">Daftar pengguna</h2><p>Atur status dan peran akun tim yang terdaftar.</p></div><span className="users-total-pill">{accounts.length} akun</span></div>
                <div className="users-toolbar">
                  <label className="users-search"><Search size={16}/><input aria-label="Cari pengguna" placeholder="Cari nama, email, atau peran…" value={query} onChange={event => setQuery(event.target.value)}/></label>
                  <label className="users-filter-label"><span className="sr-only">Filter status akun</span><select value={filter} onChange={event => setFilter(event.target.value as AccountFilter)}><option>Semua status</option><option>Aktif</option><option>Nonaktif</option></select></label>
                </div>
                <div className="users-table-wrap">
                  <table className="users-table">
                    <thead><tr><th>Pengguna</th><th>ID akun</th><th>Peran</th><th>Status</th><th><span className="sr-only">Aksi</span></th></tr></thead>
                    <tbody>
                      {visibleAccounts.map(account => {
                        const isCurrentUser = account.email.toLowerCase() === user.email.toLowerCase()
                        return <tr key={account.id}>
                          <td><div className="managed-user"><span className="managed-avatar">{account.name.split(' ').map(part => part[0]).slice(0, 2).join('').toUpperCase()}</span><span><b>{account.name}{isCurrentUser && <small className="current-user-tag">Kamu</small>}</b><small>{account.email}</small></span></div></td>
                          <td className="account-id">{account.id}</td>
                          <td><label><span className="sr-only">Peran untuk {account.name}</span><select className="account-role-select" value={account.role} onChange={event => updateRole(account.id, event.target.value)} disabled={isCurrentUser}>{roles.map(role => <option key={role}>{role}</option>)}</select></label></td>
                          <td><button type="button" className={`account-status ${account.active ? 'is-active' : 'is-inactive'}`} aria-pressed={account.active} disabled={isCurrentUser} onClick={() => toggleActive(account)}><i/>{account.active ? 'Aktif' : 'Nonaktif'}</button></td>
                          <td><button type="button" className="account-delete" aria-label={`Hapus akun ${account.name}`} title={isCurrentUser ? 'Akun yang sedang digunakan tidak dapat dihapus' : `Hapus ${account.name}`} disabled={isCurrentUser} onClick={() => removeAccount(account)}><Trash2 size={15}/></button></td>
                        </tr>
                      })}
                    </tbody>
                  </table>
                  {!visibleAccounts.length && <div className="users-empty"><Users size={22}/><b>Tidak ada pengguna ditemukan</b><span>Coba kata kunci atau filter yang berbeda.</span></div>}
                </div>
              </section>
              <p className="users-self-note">Akun yang sedang digunakan tidak dapat dinonaktifkan atau dihapus dari halaman ini.</p>
            </>
          )}
        </main>
      </div>

      {formOpen && <div className="users-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setFormOpen(false) }}>
        <section className="users-modal" role="dialog" aria-modal="true" aria-labelledby="users-modal-title">
          <div className="users-modal-head"><span className="users-modal-icon"><UserPlus size={19}/></span><button type="button" aria-label="Tutup form" onClick={() => setFormOpen(false)}><X size={18}/></button></div>
          <h2 id="users-modal-title">Tambah pengguna</h2>
          <p className="users-modal-intro">Kirim undangan email kepada anggota tim dan tentukan role aksesnya.</p>
          <form onSubmit={registerAccount} className="users-form">
            <label>Nama lengkap<input autoFocus required maxLength={80} value={form.name} onChange={event => setForm(current => ({ ...current, name: event.target.value }))} placeholder="Contoh: Maya Lestari"/></label>
            <label>Email<input required type="email" maxLength={160} autoComplete="email" value={form.email} onChange={event => setForm(current => ({ ...current, email: event.target.value }))} placeholder="nama@toko.com"/></label>
            <label>Peran dan akses<select value={form.role} onChange={event => setForm(current => ({ ...current, role: event.target.value }))}>{roles.map(role => <option key={role}>{role}</option>)}</select></label>
            <p className="users-form-note"><Mail size={14}/> Pengguna menerima tautan undangan untuk mengatur kata sandi melalui Supabase Auth.</p>
            <div className="users-form-actions"><button type="button" onClick={() => setFormOpen(false)}>Batal</button><button type="submit" className="export-button"><Plus size={15}/> Kirim undangan</button></div>
          </form>
        </section>
      </div>}
      {notice && <div className="users-toast" role="status"><Check size={16}/>{notice}</div>}
    </div>
  )
}
