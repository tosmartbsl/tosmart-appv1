'use client'

import { FormEvent, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, ArrowRight, LockKeyhole, Mail, ShieldCheck, UserRound } from 'lucide-react'
import InteractiveBrand from '@/components/landing/interactive-brand'

export default function InitialSetup() {
  const router = useRouter()
  const [available, setAvailable] = useState<boolean | null>(null)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    fetch('/api/setup', { cache: 'no-store' })
      .then(async response => {
        if (!response.ok) throw new Error('Status setup unavailable')
        return response.json() as Promise<{ available: boolean }>
      })
      .then(result => { if (active) setAvailable(result.available) })
      .catch(() => { if (active) setAvailable(false) })
    return () => { active = false }
  }, [])

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      const response = await fetch('/api/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password }),
      })
      const result = await response.json().catch(() => ({})) as { error?: string }
      if (!response.ok) throw new Error(result.error || 'Akun tidak dapat disiapkan.')
      router.replace('/login?setup=complete')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Akun tidak dapat disiapkan. Coba kembali.')
      setSubmitting(false)
    }
  }

  return (
    <main className="auth-layout">
      <aside className="auth-promo">
        <InteractiveBrand variant="auth" />
        <div className="promo-foot"><span><ShieldCheck size={15}/> Akses awal pemilik toko</span><span>© Tosmart 2026</span></div>
      </aside>
      <section className="auth-content">
        <div className="auth-mobile-brand"><InteractiveBrand variant="auth"/></div>
        <div className="auth-form-wrap">
          <Link className="auth-back" href="/login"><ArrowLeft size={15}/> Kembali ke halaman masuk</Link>
          <span className="auth-eyebrow">PENYIAPAN AWAL</span>
          <h1>Buat akun Super Admin</h1>
          <p className="auth-intro">Buat akses pemilik toko untuk mengelola semua fitur dan mengundang tim.</p>
          {available === null ? <p className="auth-notice" role="status">Memeriksa status penyiapan…</p> : !available ? (
            <div className="auth-error" role="alert">Penyiapan awal sudah selesai. Minta administrator mengirim undangan akun.</div>
          ) : (
            <form onSubmit={submit} className="auth-form">
              <label>Nama lengkap<div className="auth-input"><UserRound size={17}/><input required minLength={2} maxLength={80} autoComplete="name" value={name} onChange={event => setName(event.target.value)} placeholder="Nama pemilik toko"/></div></label>
              <label>Alamat email<div className="auth-input"><Mail size={17}/><input required type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="nama@toko.com"/></div></label>
              <label>Kata sandi <span>Minimal 12 karakter</span><div className="auth-input"><LockKeyhole size={17}/><input required type="password" minLength={12} maxLength={128} autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} placeholder="Buat kata sandi kuat"/></div></label>
              {error && <p className="auth-error" role="alert">{error}</p>}
              <button className="button button-green auth-submit" type="submit" disabled={submitting}>{submitting ? 'Menyiapkan akun…' : 'Buat akun Super Admin'}<ArrowRight size={16}/></button>
            </form>
          )}
          <p className="auth-switch">Pendaftaran ini hanya tersedia sebelum akun pertama dibuat.</p>
        </div>
      </section>
    </main>
  )
}
