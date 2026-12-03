'use client'

import { FormEvent, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, ArrowRight, Eye, EyeOff, LockKeyhole, Mail, ShieldCheck, Store } from 'lucide-react'
import InteractiveBrand from '@/components/landing/interactive-brand'

type AuthMode = 'login' | 'forgot' | 'reset'
const copy: Record<AuthMode, { eyebrow: string; title: string; description: string; button: string }> = {
  login: { eyebrow: 'SELAMAT DATANG KEMBALI', title: 'Masuk ke Tosmart', description: 'Kelola tokomu lebih mudah, mulai dari sini.', button: 'Masuk ke dashboard' },
  forgot: { eyebrow: 'BANTUAN AKUN', title: 'Lupa kata sandi?', description: 'Masukkan email akunmu dan kami akan bantu langkah berikutnya.', button: 'Kirim instruksi' },
  reset: { eyebrow: 'PENGATURAN AKUN', title: 'Atur kata sandi baru', description: 'Pilih kata sandi baru untuk mengamankan akun Tosmart-mu.', button: 'Simpan kata sandi' },
}

function PromoPanel() {
  return (
    <aside className="auth-promo">
      <InteractiveBrand variant="auth" />
      <div className="promo-foot">
        <span><ShieldCheck size={15} /> Dirancang untuk ritel Indonesia</span>
        <span>© Tosmart 2026</span>
      </div>
    </aside>
  )
}

export default function AuthPage({ mode }: { mode: AuthMode }) {
  const router = useRouter()
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [storeCode, setStoreCode] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [rememberMe, setRememberMe] = useState(true)
  const info = copy[mode]
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    setNotice('')

    if (mode !== 'login') {
      setNotice('Pemulihan kata sandi belum tersedia. Hubungi administrator toko untuk bantuan.')
      return
    }

    setLoading(true)
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeCode, email, password, rememberMe }),
      })

      if (!response.ok) {
        setError(response.status === 401
          ? 'Kode toko, email, atau kata sandi tidak sesuai.'
          : 'Layanan autentikasi sedang tidak tersedia. Coba lagi nanti.')
        return
      }

      router.replace('/dashboard')
      router.refresh()
    } catch {
      setError('Tidak dapat terhubung ke layanan autentikasi. Periksa koneksi lalu coba lagi.')
    } finally {
      setLoading(false)
    }
  }
  return <main className="auth-layout"><PromoPanel/><section className="auth-content"><div className="auth-mobile-brand"><InteractiveBrand variant="auth"/></div><div className="auth-form-wrap"><Link className="auth-back" href="/"><ArrowLeft size={15}/> Kembali ke beranda</Link><span className="auth-eyebrow">{info.eyebrow}</span><h1>{info.title}</h1><p className="auth-intro">{info.description}</p>
    <form onSubmit={submit} className="auth-form">
      {mode === 'login' && <label>Kode toko<div className="auth-input"><Store size={17}/><input type="text" value={storeCode} onChange={(e)=>setStoreCode(e.target.value.toUpperCase())} placeholder="Contoh: TOKO01" required maxLength={40} autoComplete="organization"/></div></label>}
      <label>Alamat email<div className="auth-input"><Mail size={17}/><input type="email" value={email} onChange={(e)=>setEmail(e.target.value)} placeholder="nama@toko.com" required autoComplete="email"/></div></label>
      {(mode === 'login' || mode === 'reset') && <label>Kata sandi{mode === 'login' && <Link href="/forgot-password">Lupa kata sandi?</Link>}<div className="auth-input"><LockKeyhole size={17}/><input type={showPassword?'text':'password'} value={password} onChange={(e)=>setPassword(e.target.value)} placeholder={mode==='login'?'Masukkan kata sandi':'Minimal 8 karakter'} required minLength={mode==='login'?1:8} autoComplete={mode==='login'?'current-password':'new-password'}/><button type="button" className="password-toggle" onClick={()=>setShowPassword(!showPassword)} aria-label={showPassword?'Sembunyikan kata sandi':'Tampilkan kata sandi'}>{showPassword?<EyeOff size={17}/>:<Eye size={17}/>}</button></div></label>}
      {mode === 'login' && <label className="remember-row"><input type="checkbox" checked={rememberMe} onChange={(event)=>setRememberMe(event.target.checked)}/> <span>Ingat saya di perangkat ini</span></label>}
      {error && <p className="auth-error" role="alert">{error}</p>}{notice && <p className="auth-notice" role="status">{notice}</p>}
      <button className="button button-green auth-submit" type="submit" disabled={loading}>{loading?'Memeriksa akun…':info.button}<ArrowRight size={16}/></button>
    </form>
      {mode === 'login' && <p className="auth-switch">Akun Tosmart dibuat oleh administrator toko. <Link href="/register">Daftarkan Super Admin pertama</Link> hanya untuk penyiapan awal.</p>}
    {mode==='forgot' && <Link href="/login" className="auth-secondary-link">Kembali ke halaman masuk</Link>}{mode==='reset' && <Link href="/login" className="auth-secondary-link">Kembali ke halaman masuk</Link>}
    <p className="auth-legal">Dengan melanjutkan, kamu menyetujui <a href="#ketentuan">Ketentuan Layanan</a> dan <a href="#privasi">Kebijakan Privasi</a> Tosmart.</p>
  </div><div className="auth-mobile-foot"><span><ShieldCheck size={14}/> Dibuat untuk ritel Indonesia</span><span>© Tosmart 2026</span></div></section></main>
}
