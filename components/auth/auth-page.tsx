'use client'

import { FormEvent, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, ArrowRight, Eye, EyeOff, LockKeyhole, Mail, ShieldCheck } from 'lucide-react'
import InteractiveBrand from '@/components/landing/interactive-brand'
import { createClient } from '@/lib/supabase/client'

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
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const info = copy[mode]
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    setNotice('')
    setLoading(true)
    const supabase = createClient()

    try {
      if (mode === 'login') {
        const { data, error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
        if (signInError || !data.user) {
          setError('Email atau kata sandi tidak sesuai.')
          return
        }

        const { data: profile, error: profileError } = await supabase
          .from('profiles')
          .select('full_name, role, is_active')
          .eq('user_id', data.user.id)
          .maybeSingle()

        if (profileError || !profile || !profile.is_active) {
          await supabase.auth.signOut()
          setError('Akun belum siap atau akses sedang dinonaktifkan. Hubungi administrator toko.')
          return
        }
        window.location.replace('/dashboard')
        return
      }

      if (mode === 'forgot') {
        const redirectTo = process.env.NEXT_PUBLIC_DEV_SUPABASE_REDIRECT_URL || `${window.location.origin}/auth/callback?next=/reset-password`
        await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo })
        setNotice('Jika alamat email terdaftar, instruksi pemulihan kata sandi akan dikirim.')
        return
      }

      if (password.length < 8) {
        setError('Kata sandi minimal 8 karakter.')
        return
      }
      const { error: updateError } = await supabase.auth.updateUser({ password })
      if (updateError) {
        setError('Kata sandi baru tidak dapat disimpan. Buka kembali tautan pemulihan dari email.')
        return
      }
      setNotice('Kata sandi berhasil diperbarui. Silakan masuk kembali.')
      window.setTimeout(() => router.replace('/login'), 900)
    } catch {
      setError(mode === 'login' ? 'Tidak dapat menghubungi layanan masuk. Coba kembali.' : 'Permintaan tidak dapat diproses. Coba kembali.')
    } finally {
      setLoading(false)
    }
  }
  return <main className="auth-layout"><PromoPanel/><section className="auth-content"><div className="auth-mobile-brand"><InteractiveBrand variant="auth"/></div><div className="auth-form-wrap"><Link className="auth-back" href="/"><ArrowLeft size={15}/> Kembali ke beranda</Link><span className="auth-eyebrow">{info.eyebrow}</span><h1>{info.title}</h1><p className="auth-intro">{info.description}</p>
    <form onSubmit={submit} className="auth-form">
      {mode !== 'reset' && <label>Alamat email<div className="auth-input"><Mail size={17}/><input type="email" value={email} onChange={(e)=>setEmail(e.target.value)} placeholder="nama@toko.com" required autoComplete="email"/></div></label>}
      {(mode === 'login' || mode === 'reset') && <label>Kata sandi{mode === 'login' && <Link href="/forgot-password">Lupa kata sandi?</Link>}<div className="auth-input"><LockKeyhole size={17}/><input type={showPassword?'text':'password'} value={password} onChange={(e)=>setPassword(e.target.value)} placeholder={mode==='login'?'Masukkan kata sandi':'Minimal 8 karakter'} required minLength={mode==='login'?1:8} autoComplete={mode==='login'?'current-password':'new-password'}/><button type="button" className="password-toggle" onClick={()=>setShowPassword(!showPassword)} aria-label={showPassword?'Sembunyikan kata sandi':'Tampilkan kata sandi'}>{showPassword?<EyeOff size={17}/>:<Eye size={17}/>}</button></div></label>}
      {mode === 'login' && <label className="remember-row"><input type="checkbox" defaultChecked/> <span>Ingat saya di perangkat ini</span></label>}
      {error && <p className="auth-error" role="alert">{error}</p>}{notice && <p className="auth-notice" role="status">{notice}</p>}
      <button className="button button-green auth-submit" type="submit" disabled={loading}>{loading?'Memeriksa akun…':info.button}<ArrowRight size={16}/></button>
    </form>
    {mode === 'login' && <div className="demo-box"><div className="demo-box-title"><span><ShieldCheck size={14}/> AKUN TOKO</span><span className="demo-badge">Supabase Auth</span></div><p>Masuk menggunakan akun yang diundang administrator. Untuk pemilik baru, penyiapan Super Admin hanya tersedia sebelum akun pertama dibuat.</p><Link href="/register" className="auth-secondary-link">Penyiapan akun pemilik awal</Link></div>}
      {mode === 'login' && <p className="auth-switch">Akun Tosmart dibuat dan diberikan oleh administrator toko.</p>}
    {mode==='forgot' && <Link href="/login" className="auth-secondary-link">Kembali ke halaman masuk</Link>}{mode==='reset' && <Link href="/login" className="auth-secondary-link">Kembali ke halaman masuk</Link>}
    <p className="auth-legal">Dengan melanjutkan, kamu menyetujui <a href="#ketentuan">Ketentuan Layanan</a> dan <a href="#privasi">Kebijakan Privasi</a> Tosmart.</p>
  </div><div className="auth-mobile-foot"><span><ShieldCheck size={14}/> Dibuat untuk ritel Indonesia</span><span>© Tosmart 2026</span></div></section></main>
}
