'use client'

import { FormEvent, useEffect, useState } from 'react'
import useSWR from 'swr'
import Link from 'next/link'
import { Check, ChevronRight, Mail, Pencil, Plus, Power, Search, ShieldCheck, UserPlus, Users, X } from 'lucide-react'
import { AppSidebar, Topbar } from './dashboard-shell'
import { useAuthSession } from '@/components/auth/session-provider'
type ManagedAccount = { id: string; name: string; email: string; role: string; roleCode: string | null; isActive: boolean }
type AccountFilter = 'Semua status' | 'Aktif' | 'Nonaktif'
type UserResponse = { users: ManagedAccount[]; total: number; activeTotal: number; adminTotal: number; filteredTotal: number; page: number; pageSize: number; pages: number }
type UserForm = { name: string; email: string; roleCode: string; password: string }

const roles = [
  { code: 'ADMIN', name: 'Admin' },
  { code: 'MANAGER', name: 'Manajer' },
  { code: 'CASHIER', name: 'Kasir' },
  { code: 'BARISTA', name: 'Barista' },
]

async function fetchUsers([endpoint, query, filter, page]: [string, string, AccountFilter, number]): Promise<UserResponse> {
  const params = new URLSearchParams({ page: String(page), pageSize: '50' })
  if (query.trim()) params.set('q', query.trim())
  if (filter !== 'Semua status') params.set('status', filter === 'Aktif' ? 'active' : 'inactive')
  const response = await fetch(`${endpoint}?${params}`, { cache: 'no-store' })
  const result = await response.json()
  if (!response.ok || !result.ok) throw new Error(result.error?.message || 'Daftar pengguna tidak dapat dimuat.')
  return result.data as UserResponse
}

async function submitUser(url: string, method: 'POST' | 'PATCH', body: Record<string, unknown>) {
  const response = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const result = await response.json()
  if (!response.ok || !result.ok) throw new Error(result.error?.message || 'Perubahan pengguna gagal disimpan.')
  return result.data
}

export default function UserManagementWorkspace() {
  const { user } = useAuthSession()
  const [menuOpen, setMenuOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<AccountFilter>('Semua status')
  const [page, setPage] = useState(1)
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<ManagedAccount | null>(null)
  const [notice, setNotice] = useState('')
  const [form, setForm] = useState<UserForm>({ name: '', email: '', roleCode: 'CASHIER', password: '' })
  const statusFilter = filter
  const { data, error, isLoading, mutate } = useSWR<UserResponse, Error>(['/api/users', query, statusFilter, page], fetchUsers)
  const accounts = data?.users ?? []
  const visibleAccounts = accounts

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

  const canManageUsers = user?.role.toLowerCase() === 'super admin'
  const activeCount = data?.activeTotal ?? 0
  const adminCount = data?.adminTotal ?? 0
  const openUserForm = (account?: ManagedAccount) => {
    setEditing(account ?? null)
    setForm({ name: account?.name ?? '', email: account?.email ?? '', roleCode: account?.roleCode ?? 'CASHIER', password: '' })
    setFormOpen(true)
  }

  const saveUser = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    try {
      const body = {
        name: form.name.trim(),
        email: form.email.trim().toLowerCase(),
        ...(editing?.roleCode !== 'SUPER_ADMIN' ? { roleCode: form.roleCode } : {}),
        ...(form.password ? { password: form.password } : {}),
      }
      await submitUser(editing ? `/api/users/${encodeURIComponent(editing.id)}` : '/api/users', editing ? 'PATCH' : 'POST', body)
      await mutate()
      setFormOpen(false)
      setNotice(editing ? 'Data pengguna berhasil diperbarui.' : 'Pengguna berhasil ditambahkan.')
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'Perubahan pengguna gagal disimpan.')
    }
  }

  const updateRole = async (account: ManagedAccount, roleCode: string) => {
    try {
      await submitUser(`/api/users/${encodeURIComponent(account.id)}`, 'PATCH', { roleCode })
      await mutate()
      setNotice('Hak akses pengguna berhasil diperbarui.')
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'Hak akses pengguna gagal diperbarui.')
    }
  }

  const toggleActive = async (account: ManagedAccount) => {
    if (account.email.toLowerCase() === user?.email.toLowerCase()) return
    try {
      await submitUser(`/api/users/${encodeURIComponent(account.id)}`, 'PATCH', { isActive: !account.isActive })
      await mutate()
      setNotice(account.isActive ? 'Akun pengguna dinonaktifkan.' : 'Akun pengguna diaktifkan kembali.')
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'Status pengguna gagal diperbarui.')
    }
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
            {canManageUsers && <button className="export-button" onClick={() => openUserForm()}><UserPlus size={15}/> Tambah pengguna</button>}
          </div>

          {!canManageUsers ? (
            <section className="panel users-access-denied" role="alert">
              <ShieldCheck size={23}/>
              <div><h2>Akses khusus Super Admin</h2><p>Gunakan akun Super Admin untuk mengelola daftar pengguna.</p></div>
              <Link href="/dashboard">Kembali ke dashboard</Link>
            </section>
          ) : (
            <>
              {error && <div className="users-demo-notice" role="alert"><ShieldCheck size={17}/><p><b>Data pengguna tidak dapat dimuat.</b> {error.message} <button type="button" onClick={() => void mutate()}>Coba lagi</button></p></div>}
              {isLoading && <div className="users-demo-notice" role="status" aria-live="polite"><ShieldCheck size={17}/><p>Memuat data pengguna…</p></div>}
              <section className="users-metrics" aria-label="Ringkasan akun">
                <article><span className="users-metric-icon"><Users size={17}/></span><small>Total akun</small><strong>{data?.total ?? 0}</strong><span>akun terdaftar</span></article>
                <article><span className="users-metric-icon users-metric-active"><Check size={17}/></span><small>Akun aktif</small><strong>{activeCount}</strong><span>dapat digunakan</span></article>
                <article><span className="users-metric-icon users-metric-admin"><ShieldCheck size={17}/></span><small>Akun berakses admin</small><strong>{adminCount}</strong><span>akses pengelolaan</span></article>
                <article><span className="users-metric-icon users-metric-inactive"><X size={17}/></span><small>Nonaktif</small><strong>{Math.max(0, (data?.total ?? 0) - activeCount)}</strong><span>akses dijeda</span></article>
              </section>

              <section className="panel users-table-panel" aria-labelledby="users-list-title">
                <div className="users-panel-heading"><div><h2 id="users-list-title">Daftar pengguna</h2><p>Atur status dan peran pengguna toko.</p></div><span className="users-total-pill">{data?.filteredTotal ?? 0} akun</span></div>
                <div className="users-toolbar">
                  <label className="users-search"><Search size={16}/><input aria-label="Cari pengguna" placeholder="Cari nama, email, atau peran…" value={query} onChange={event => { setPage(1); setQuery(event.target.value) }}/></label>
                  <label className="users-filter-label"><span className="sr-only">Filter status akun</span><select value={filter} onChange={event => { setPage(1); setFilter(event.target.value as AccountFilter) }}><option>Semua status</option><option>Aktif</option><option>Nonaktif</option></select></label>
                </div>
                <div className="users-table-wrap">
                  <table className="users-table">
                    <thead><tr><th>Pengguna</th><th>ID akun</th><th>Peran</th><th>Status</th><th><span className="sr-only">Aksi</span></th></tr></thead>
                    <tbody>
                      {visibleAccounts.map(account => {
                        const isCurrentUser = account.email.toLowerCase() === user?.email.toLowerCase()
                        return <tr key={account.id}>
                          <td><div className="managed-user"><span className="managed-avatar">{account.name.split(' ').map(part => part[0]).slice(0, 2).join('').toUpperCase()}</span><span><b>{account.name}{isCurrentUser && <small className="current-user-tag">Kamu</small>}</b><small>{account.email}</small></span></div></td>
                          <td className="account-id">{account.id}</td>
                          <td><label><span className="sr-only">Peran untuk {account.name}</span><select className="account-role-select" value={account.roleCode ?? ''} onChange={event => updateRole(account, event.target.value)} disabled={isCurrentUser || !account.roleCode}>{account.roleCode === 'SUPER_ADMIN' && <option value="SUPER_ADMIN" disabled>Super Admin</option>}{roles.map(role => <option key={role.code} value={role.code}>{role.name}</option>)}</select></label></td>
                          <td><button type="button" className={`account-status ${account.isActive ? 'is-active' : 'is-inactive'}`} aria-pressed={account.isActive} disabled={isCurrentUser} onClick={() => toggleActive(account)}><i/>{account.isActive ? 'Aktif' : 'Nonaktif'}</button></td>
                          <td className="users-actions-cell"><button type="button" className="account-delete" aria-label={`Edit akun ${account.name}`} title={`Edit ${account.name}`} onClick={() => openUserForm(account)}><Pencil size={15}/></button><button type="button" className="account-delete" aria-label={`${account.isActive ? 'Nonaktifkan' : 'Aktifkan'} akun ${account.name}`} title={`${account.isActive ? 'Nonaktifkan' : 'Aktifkan'} ${account.name}`} disabled={isCurrentUser} onClick={() => toggleActive(account)}><Power size={15}/></button></td>
                        </tr>
                      })}
                    </tbody>
                  </table>
                  {!isLoading && !error && !visibleAccounts.length && <div className="users-empty"><Users size={22}/><b>Tidak ada pengguna ditemukan</b><span>Coba kata kunci atau filter yang berbeda.</span></div>}
                </div>
                {(data?.pages ?? 1) > 1 && <nav className="users-pagination" aria-label="Halaman pengguna"><button type="button" onClick={() => setPage(value => Math.max(1, value - 1))} disabled={page <= 1}>Sebelumnya</button><span>Halaman {data?.page ?? page} dari {data?.pages ?? 1}</span><button type="button" onClick={() => setPage(value => Math.min(data?.pages ?? value, value + 1))} disabled={page >= (data?.pages ?? 1)}>Berikutnya</button></nav>}
              </section>
              <p className="users-self-note">Akun yang sedang digunakan tidak dapat dinonaktifkan dari halaman ini.</p>
            </>
          )}
        </main>
      </div>

      {formOpen && <div className="users-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setFormOpen(false) }}>
        <section className="users-modal" role="dialog" aria-modal="true" aria-labelledby="users-modal-title">
          <div className="users-modal-head"><span className="users-modal-icon"><UserPlus size={19}/></span><button type="button" aria-label="Tutup form" onClick={() => setFormOpen(false)}><X size={18}/></button></div>
          <h2 id="users-modal-title">{editing ? 'Edit pengguna' : 'Tambah pengguna'}</h2>
          <p className="users-modal-intro">{editing ? 'Perbarui profil dan akses anggota tim.' : 'Buat akun anggota tim dengan kata sandi awal yang aman.'}</p>
          <form onSubmit={saveUser} className="users-form">
            <label>Nama lengkap<input autoFocus required maxLength={180} value={form.name} onChange={event => setForm(current => ({ ...current, name: event.target.value }))} placeholder="Contoh: Maya Lestari"/></label>
            <label>Email<input required type="email" maxLength={254} autoComplete="email" value={form.email} onChange={event => setForm(current => ({ ...current, email: event.target.value }))} placeholder="nama@toko.com"/></label>
            <label>Peran dan akses<select value={form.roleCode} onChange={event => setForm(current => ({ ...current, roleCode: event.target.value }))} disabled={editing?.roleCode === 'SUPER_ADMIN'}>{editing?.roleCode === 'SUPER_ADMIN' && <option value="SUPER_ADMIN">Super Admin</option>}{roles.map(role => <option key={role.code} value={role.code}>{role.name}</option>)}</select></label>
            <label>{editing ? 'Kata sandi baru (opsional)' : 'Kata sandi awal'}<input type="password" required={!editing} minLength={8} maxLength={1024} autoComplete="new-password" value={form.password} onChange={event => setForm(current => ({ ...current, password: event.target.value }))} placeholder={editing ? 'Kosongkan jika tidak diubah' : 'Minimal 8 karakter'}/></label>
            <p className="users-form-note"><Mail size={14}/> Kata sandi di-hash di server. Berikan kata sandi awal kepada pengguna melalui kanal yang aman.</p>
            <div className="users-form-actions"><button type="button" onClick={() => setFormOpen(false)}>Batal</button><button type="submit" className="export-button"><Plus size={15}/> {editing ? 'Simpan perubahan' : 'Tambahkan pengguna'}</button></div>
          </form>
        </section>
      </div>}
      {notice && <div className="users-toast" role="status"><Check size={16}/>{notice}</div>}
    </div>
  )
}
