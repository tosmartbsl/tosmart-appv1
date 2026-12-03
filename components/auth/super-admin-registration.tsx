'use client'

import { FormEvent, useState } from 'react'
import Link from 'next/link'
import useSWR from 'swr'
import { ArrowLeft, ArrowRight, KeyRound, LockKeyhole, Mail, ShieldCheck, Store, UserRound } from 'lucide-react'
import InteractiveBrand from '@/components/landing/interactive-brand'

type RegistrationStatus = {
  available: boolean
  reason: 'ready' | 'setup_not_configured' | 'already_registered' | 'catalog_not_ready'
}

async function fetchRegistrationStatus(url: string): Promise<RegistrationStatus> {
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(10_000) })
  const body = await response.json()
  if (!response.ok) throw new Error('Status registrasi belum dapat diperiksa.')
  return body.data as RegistrationStatus
}

export default function SuperAdminRegistration() {
  const { data: status, error: statusError, isLoading } = useSWR<RegistrationStatus>(
    '/api/auth/super-admin-registration',
    fetchRegistrationStatus,
    { revalidateOnFocus: false, shouldRetryOnError: false },
  )
  const [storeCode, setStoreCode] = useState('')
  const [storeName, setStoreName] = useState('')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [setupToken, setSetupToken] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [complete, setComplete] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (password !== confirmPassword) {
      setError('Konfirmasi kata sandi belum sama.')
      return
    }

    setLoading(true)
    try {
      const response = await fetch('/api/auth/super-admin-registration', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ setupToken, storeCode, storeName, name, email, password }),
      })
      const body = await response.json()
      if (!response.ok) {
        setError(body.error?.message ?? 'Pendaftaran belum dapat diselesaikan. Coba lagi.')
        return
      }
      setComplete(true)
    } catch {
      setError('Tidak dapat terhubung ke layanan pendaftaran. Periksa koneksi lalu coba lagi.')
    } finally {
      setLoading(false)
    }
  }

  const registrationClosed = status && !status.available && status.reason === 'already_registered'
  const setupNotReady = status && !status.available && status.reason !== 'already_registered'

  return (
    <main className="auth-layout">
      <aside className="auth-promo">
        <InteractiveBrand variant="auth" />
        <div className="promo-copy super-admin-promo-copy">
          <span className="section-kicker"><ShieldCheck size={14} /> AKSES PENGELOLA UTAMA</span>
          <h2>Mulai kelola <span>Tosmart</span> dengan aman.</h2>
          <p>Super Admin pertama membuka akses pengelolaan toko dan seluruh fitur operasional Tosmart.</p>
        </div>
        <div className="promo-foot">
          <span><ShieldCheck size={15} /> Penyiapan aman untuk Tosmart</span>
          <span>© Tosmart 2026</span>
        </div>
      </aside>
      <section className="auth-content">
        <div className="auth-mobile-brand"><InteractiveBrand variant="auth" /></div>
        <div className="auth-form-wrap">
          <Link className="auth-back" href="/login"><ArrowLeft size={15} /> Kembali ke halaman masuk</Link>
          <span className="auth-eyebrow">PENYIAPAN PERTAMA</span>
          <h1>{complete ? 'Akun admin siap' : 'Daftarkan Super Admin'}</h1>
          <p className="auth-intro">{complete
            ? 'Akun Super Admin pertama berhasil dibuat. Silakan masuk menggunakan kode toko dan akun yang baru didaftarkan.'
            : 'Formulir ini hanya dapat digunakan satu kali untuk membuat akun Super Admin pertama.'}</p>

          {complete ? (
            <div className="auth-form">
              <p className="auth-notice" role="status">Penyiapan selesai. Simpan kode toko yang tadi kamu masukkan untuk digunakan saat masuk.</p>
              <Link className="button button-green auth-submit" href="/login">Lanjut ke halaman masuk <ArrowRight size={16} /></Link>
            </div>
          ) : isLoading ? (
            <p className="auth-notice" role="status">Memeriksa kesiapan pendaftaran…</p>
          ) : statusError ? (
            <p className="auth-error" role="alert">Status pendaftaran tidak dapat diperiksa. Database Tosmart perlu disiapkan terlebih dahulu.</p>
          ) : registrationClosed ? (
            <div className="auth-form">
              <p className="auth-notice" role="status">Pendaftaran Super Admin pertama sudah ditutup. Hubungi administrator untuk akses akun berikutnya.</p>
              <Link className="auth-secondary-link" href="/login">Masuk ke Tosmart</Link>
            </div>
          ) : setupNotReady ? (
            <p className="auth-error" role="alert">Pendaftaran awal belum siap. Pastikan token setup dan database aplikasi sudah dikonfigurasi.</p>
          ) : status?.available ? (
            <form onSubmit={submit} className="auth-form">
              <label>Kode toko<div className="auth-input"><Store size={17} aria-hidden="true" /><input type="text" value={storeCode} onChange={(event) => setStoreCode(event.target.value.toUpperCase())} placeholder="Contoh: TOKO01" required maxLength={40} autoComplete="organization" /></div></label>
              <label>Nama toko<div className="auth-input"><Store size={17} aria-hidden="true" /><input type="text" value={storeName} onChange={(event) => setStoreName(event.target.value)} placeholder="Nama toko kamu" required maxLength={160} autoComplete="organization-title" /></div></label>
              <label>Nama lengkap<div className="auth-input"><UserRound size={17} aria-hidden="true" /><input type="text" value={name} onChange={(event) => setName(event.target.value)} placeholder="Nama Super Admin" required maxLength={180} autoComplete="name" /></div></label>
              <label>Alamat email<div className="auth-input"><Mail size={17} aria-hidden="true" /><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="nama@toko.com" required maxLength={254} autoComplete="email" /></div></label>
              <label>Kata sandi<div className="auth-input"><LockKeyhole size={17} aria-hidden="true" /><input type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Minimal 8 karakter" required minLength={8} maxLength={1024} autoComplete="new-password" /></div></label>
              <label>Ulangi kata sandi<div className="auth-input"><LockKeyhole size={17} aria-hidden="true" /><input type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="Masukkan ulang kata sandi" required minLength={8} maxLength={1024} autoComplete="new-password" /></div></label>
              <label>Token penyiapan<div className="auth-input"><KeyRound size={17} aria-hidden="true" /><input type="password" value={setupToken} onChange={(event) => setSetupToken(event.target.value)} placeholder="Token rahasia yang sudah disiapkan" required minLength={32} maxLength={1024} autoComplete="off" spellCheck={false} /></div></label>
              {error && <p className="auth-error" role="alert">{error}</p>}
              <p className="auth-notice">Jika belum ada toko di database, formulir ini akan membuat toko pertama. Token rahasia hanya dipakai untuk mengunci pendaftaran awal.</p>
              <button className="button button-green auth-submit" type="submit" disabled={loading}>{loading ? 'Menyiapkan akun…' : 'Buat akun Super Admin'}<ArrowRight size={16} /></button>
            </form>
          ) : null}
        </div>
        <div className="auth-mobile-foot"><span><ShieldCheck size={14} /> Penyiapan aman untuk Tosmart</span><span>© Tosmart 2026</span></div>
      </section>
    </main>
  )
}
