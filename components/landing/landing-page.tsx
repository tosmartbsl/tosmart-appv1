import Image from 'next/image'
import Link from 'next/link'
import { ArrowDown, ArrowRight } from 'lucide-react'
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
    <section className="tara-hero" aria-labelledby="landing-title">
      <div className="tara-hero-network" aria-hidden="true">
        <svg viewBox="0 0 1440 620" preserveAspectRatio="xMidYMid slice">
          <g className="tara-network-lines">
            <path d="M18 80 160 25 270 145 405 72 520 190 660 92 790 178 930 48 1080 152 1220 54 1418 132" />
            <path d="M-20 330 120 245 260 365 390 270 535 390 680 270 825 380 970 255 1115 370 1260 255 1460 355" />
            <path d="M80 600 190 470 330 580 465 445 610 575 755 450 900 585 1040 455 1180 570 1320 440 1450 530" />
            <path d="M160 25 120 245 190 470M270 145 260 365 330 580M405 72 390 270 465 445M520 190 535 390 610 575M660 92 680 270 755 450M790 178 825 380 900 585M930 48 970 255 1040 455M1080 152 1115 370 1180 570M1220 54 1260 255 1320 440" />
          </g>
          <g className="tara-network-nodes">
            <circle cx="160" cy="25" r="3" /><circle cx="270" cy="145" r="3" /><circle cx="405" cy="72" r="3" />
            <circle cx="520" cy="190" r="3" /><circle cx="660" cy="92" r="3" /><circle cx="790" cy="178" r="3" />
            <circle cx="930" cy="48" r="3" /><circle cx="1080" cy="152" r="3" /><circle cx="1220" cy="54" r="3" />
            <circle cx="120" cy="245" r="3" /><circle cx="260" cy="365" r="3" /><circle cx="390" cy="270" r="3" />
            <circle cx="535" cy="390" r="3" /><circle cx="680" cy="270" r="3" /><circle cx="825" cy="380" r="3" />
            <circle cx="970" cy="255" r="3" /><circle cx="1115" cy="370" r="3" /><circle cx="1260" cy="255" r="3" />
            <circle cx="190" cy="470" r="3" /><circle cx="330" cy="580" r="3" /><circle cx="465" cy="445" r="3" />
            <circle cx="610" cy="575" r="3" /><circle cx="755" cy="450" r="3" /><circle cx="900" cy="585" r="3" />
            <circle cx="1040" cy="455" r="3" /><circle cx="1180" cy="570" r="3" /><circle cx="1320" cy="440" r="3" />
          </g>
        </svg>
      </div>
      <div className="tara-hero-inner">
        <div className="tara-hero-copy">
          <span className="tara-eyebrow"><i aria-hidden="true" /> SELAMAT DATANG DI TOSMART APP</span>
          <h1 id="landing-title">Belanja tanpa drama,<br /><span>transaksi tanpa ribet.</span></h1>
          <p>Karena waktu lebih baik dihabiskan untuk melayani pelanggan, bukan untuk mengurus transaksi yang rumit.</p>
          <div className="tara-hero-actions">
            <Link href="/login" className="tara-button tara-button-primary">Masuk ke akun <ArrowRight size={16} aria-hidden="true" /></Link>
            <Link href="#fitur" className="tara-button tara-button-quiet">Kenali Tosmart <ArrowDown size={15} aria-hidden="true" /></Link>
          </div>
          <div className="tara-hero-footnote"><span className="tara-footnote-mark"><span /><span /><span /></span><span>Lebih teratur, tanpa menambah rumit harimu.</span></div>
        </div>
        <div className="tara-hero-visual"><LandingDashboardPreview /></div>
      </div>
      <div className="tara-hero-bottom" aria-label="Fitur utama Tosmart">
        <span><i aria-hidden="true" /> KASIR</span><span><i aria-hidden="true" /> PRODUK & STOK</span><span><i aria-hidden="true" /> PEMBELIAN</span><span><i aria-hidden="true" /> LAPORAN</span>
      </div>
    </section>
  )
}

export default function LandingPage() {
  return (
    <main className="tara-landing">
      <header className="tara-header">
        <div className="tara-header-inner">
          <Brand />
          <nav className="tara-nav" aria-label="Navigasi utama">
            <Link href="#fitur">Fitur</Link>
            <Link href="#manfaat">Manfaat</Link>
            <Link href="#cara-kerja">Cara kerja</Link>
          </nav>
          <Link className="tara-header-cta" href="/login">Masuk <ArrowRight size={15} aria-hidden="true" /></Link>
        </div>
      </header>
      <HeroSection />
      <LandingSections />
    </main>
  )
}
