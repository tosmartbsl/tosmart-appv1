import Image from 'next/image'
import Link from 'next/link'
import { ArrowDown, ArrowRight, Sparkles } from 'lucide-react'
import LandingDashboardPreview from '@/components/landing/landing-dashboard-preview'
import LandingSections from '@/components/landing/landing-sections'

function Brand() {
  return (
    <Link href="/" className="tara-brand" aria-label="Tosmart beranda">
      <Image src="/tosmart-full.png" alt="Tosmart" width={150} height={58} priority />
    </Link>
  )
}

function HeroSection() {
  return (
    <section className="tara-hero tara-hero-redesign" aria-labelledby="landing-title">
      <div className="tara-hero-grid" aria-hidden="true" />
      <div className="tara-hero-glow tara-hero-glow-one" aria-hidden="true" />
      <div className="tara-hero-glow tara-hero-glow-two" aria-hidden="true" />
      <div className="tara-hero-network" aria-hidden="true">
        <svg viewBox="0 0 900 700" preserveAspectRatio="xMidYMid meet">
          <g className="tara-network-lines">
            <path d="M70 90 210 30 350 150 500 70 650 190 820 90M20 330 180 230 340 360 500 250 660 390 850 270M90 610 230 470 390 600 550 460 720 590 880 470M210 30 180 230 230 470M350 150 340 360 390 600M500 70 500 250 550 460M650 190 660 390 720 590" />
          </g>
          <g className="tara-network-nodes">
            <circle cx="70" cy="90" r="4" /><circle cx="210" cy="30" r="4" /><circle cx="350" cy="150" r="4" />
            <circle cx="500" cy="70" r="4" /><circle cx="650" cy="190" r="4" /><circle cx="820" cy="90" r="4" />
            <circle cx="180" cy="230" r="4" /><circle cx="340" cy="360" r="4" /><circle cx="500" cy="250" r="4" />
            <circle cx="660" cy="390" r="4" /><circle cx="850" cy="270" r="4" /><circle cx="230" cy="470" r="4" />
            <circle cx="390" cy="600" r="4" /><circle cx="550" cy="460" r="4" /><circle cx="720" cy="590" r="4" />
          </g>
        </svg>
      </div>

      <div className="tara-hero-inner tara-hero-inner-redesign">
        <div className="tara-hero-copy tara-hero-copy-redesign">
          <span className="tara-eyebrow tara-eyebrow-pill"><Sparkles size={13} aria-hidden="true" /> SISTEM OPERASIONAL TOKO DALAM SATU TEMPAT</span>
          <h1 id="landing-title">Kelola toko lebih <span>cerdas.</span><br />Jalani bisnis lebih <span>leluasa.</span></h1>
          <p>Satukan transaksi, produk, stok, pembelian, dan laporan dalam satu alur kerja yang terasa lebih sederhana. Kamu fokus ke pelanggan, Tosmart bantu urusan operasional.</p>
          <div className="tara-hero-actions tara-hero-actions-redesign">
            <Link href="/login" className="tara-button tara-button-primary">Mulai gunakan Tosmart <ArrowRight size={17} aria-hidden="true" /></Link>
            <Link href="#fitur" className="tara-button tara-button-quiet">Jelajahi fitur <ArrowDown size={15} aria-hidden="true" /></Link>
          </div>
          <div className="tara-hero-proof">
            <span className="tara-proof-icon"><span /><span /><span /></span>
            <span><b>Semua aktivitas lebih terhubung.</b><small>Dari meja kasir hingga ringkasan bisnis.</small></span>
          </div>
        </div>

        <div className="tara-hero-visual tara-hero-visual-redesign">
          <div className="tara-visual-kicker"><span className="tara-live-dot" /> TOSMART BUSINESS OVERVIEW</div>
          <div className="tara-visual-frame">
            <div className="tara-visual-frame-glow" aria-hidden="true" />
            <LandingDashboardPreview />
          </div>
          <div className="tara-floating-chip tara-floating-chip-top"><span className="tara-chip-icon">↗</span><span><small>RINGKASAN PENJUALAN</small><b>Semua dalam pantauan</b></span></div>
          <div className="tara-floating-chip tara-floating-chip-bottom"><span className="tara-chip-check">✓</span><span><small>OPERASIONAL TOKO</small><b>Lebih rapi setiap hari</b></span></div>
        </div>
      </div>

      <div className="tara-hero-bottom tara-hero-bottom-redesign" aria-label="Modul utama Tosmart">
        <span className="tara-modules-label">SATU EKOSISTEM UNTUK</span>
        <span><i aria-hidden="true" /> KASIR POS</span><span><i aria-hidden="true" /> PRODUK & STOK</span><span><i aria-hidden="true" /> PEMBELIAN</span><span><i aria-hidden="true" /> LAPORAN</span>
      </div>
      <div className="tara-hero-scroll" aria-hidden="true"><span /> SCROLL UNTUK MENJELAJAH</div>
    </section>
  )
}

export default function LandingPage() {
  return (
    <main className="tara-landing tara-landing-redesign">
      <header className="tara-header tara-header-redesign">
        <div className="tara-header-inner">
          <Brand />
          <nav className="tara-nav" aria-label="Navigasi utama">
            <Link href="#fitur">Fitur</Link>
            <Link href="#manfaat">Manfaat</Link>
            <Link href="#cara-kerja">Cara kerja</Link>
          </nav>
          <Link className="tara-header-cta" href="/login">Masuk ke akun <ArrowRight size={15} aria-hidden="true" /></Link>
        </div>
      </header>
      <HeroSection />
      <LandingSections />
    </main>
  )
}
