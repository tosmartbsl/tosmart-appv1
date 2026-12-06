'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import useSWR, { useSWRConfig } from 'swr'
import { usePathname } from 'next/navigation'
import Link from 'next/link'
import { Search, Plus, Minus, Trash2, ShoppingCart, CreditCard, Banknote, QrCode, Wallet, Check, Coffee, X, Package, Boxes, Tag, ArrowRight, Barcode, SlidersHorizontal, MessageCircle, Printer, Eye, SearchCheck, History, ShieldCheck, LockKeyhole } from 'lucide-react'
import { AppSidebar, Topbar } from './dashboard-shell'
import { TOSCO_CATEGORY } from '@/lib/tosco'
import { DEFAULT_PRODUCT_UNITS, isValidUnitConversionFactor, type ProductPurchaseUnit } from '@/lib/product-units'
import ProductPurchaseUnitsEditor, { type PurchaseUnitDraft } from './product-purchase-units-editor'
import PosTransactionHistory from './pos-transaction-history'
import { useAuthSession } from '@/components/auth/session-provider'
import { PERMISSIONS } from '@/lib/auth/permission-codes'
import { getRoleHomePath, roleCanAccessRoute, roleHasPermission } from '@/lib/auth/role-permissions'

type Product = { id: string; name: string; sku: string; category: string; price: number; cost: number; stock: number; min: number; status: boolean; color: string; unit: string; purchaseUnits?: ProductPurchaseUnit[] }
type SaleItem = { id: string; name: string; sku: string; quantity: number; price: number; category?: string; unit?: string }
type Sale = { invoice: string; date: string; total: number; cashRoundingAmount?: number; payment: string; cashReceived?: number; change?: number; status?: string; cancelled?: boolean; cancellationReason?: string; orderStatus?: 'waiting' | 'ready'; customer?: string; customerPhone?: string; cashier?: string; items?: SaleItem[] }
type CatalogData = { products: Product[]; categories: string[]; units: string[] }
type SalesData = { sales: Sale[] }
const currency = (n: number) => `Rp ${n.toLocaleString('id-ID')}`
const toWhatsAppNumber = (value: string) => {
  const digits = value.replace(/\D/g, '')
  if (digits.startsWith('00')) return digits.slice(2)
  if (digits.startsWith('62')) return digits
  if (digits.startsWith('0')) return `62${digits.slice(1)}`
  return `62${digits}`
}
const isValidWhatsAppNumber = (value: string) => /^628[1-9][0-9]{6,10}$/.test(toWhatsAppNumber(value))
async function fetchApi<T>(url: string): Promise<T> {
  const response = await fetch(url)
  const payload = await response.json()
  if (!response.ok || !payload.ok) throw new Error(payload.error?.message || 'Gagal memuat data.')
  return payload.data as T
}

export default function PhaseTwoWorkspace() {
  const pathname = usePathname()
  const { user } = useAuthSession()
  const { mutate: mutateCache } = useSWRConfig()
  const [menuOpen, setMenuOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [checkoutPending, setCheckoutPending] = useState(false)
  const checkoutRequest = useRef<{ fingerprint: string; key: string } | null>(null)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('Semua produk')
  const [cart, setCart] = useState<Record<string, number>>({})
  const [payment, setPayment] = useState('Tunai')
  const [cash, setCash] = useState('')
  const [cashRoundingChoice, setCashRoundingChoice] = useState<'accept' | 'decline' | null>(null)
  const [customerName, setCustomerName] = useState('')
  const [customerWhatsApp, setCustomerWhatsApp] = useState('')
  const [notice, setNotice] = useState('')
  const [heldCart, setHeldCart] = useState<Record<string, number> | null>(null)
  const [receipt, setReceipt] = useState<{ invoice: string; date: string; total: number; cashRoundingAmount: number; payment: string; customerName: string; customerPhone: string; items: { product: Product; qty: number }[] } | null>(null)
  const [modal, setModal] = useState(false)
  const [editing, setEditing] = useState<Product | null>(null)
  const [form, setForm] = useState({ name: '', sku: '', category: 'Sembako', price: '', cost: '', stock: '', min: '5', unit: DEFAULT_PRODUCT_UNITS[0] })
  const [purchaseUnitDrafts, setPurchaseUnitDrafts] = useState<PurchaseUnitDraft[]>([])
  const isPos = pathname === '/pos'
  const isCatalog = pathname === '/catalog'
  const isInventory = pathname === '/inventory'
  const canSearchPos = roleHasPermission(user.role, PERMISSIONS.posSearch)
  const canCheckout = roleHasPermission(user.role, PERMISSIONS.posCheckout)
  const canCancelPos = roleHasPermission(user.role, PERMISSIONS.posCancel)
  const canManageProducts = roleHasPermission(user.role, PERMISSIONS.productsCreate)
  const canManageCatalog = roleHasPermission(user.role, PERMISSIONS.catalogCreate)
  const canViewPosHistory = roleHasPermission(user.role, PERMISSIONS.posView)
  const catalogMode = isPos ? 'pos' : isCatalog ? 'catalog' : 'products'
  const { data: catalogData, error: catalogError, mutate: mutateCatalog } = useSWR<CatalogData>(`/api/catalog?mode=${catalogMode}`, fetchApi)
  const { data: salesData, mutate: mutateSales } = useSWR<SalesData>(isPos && canViewPosHistory ? '/api/pos' : null, fetchApi)
  const isSuperAdmin = ['SUPER_ADMIN', 'SUPER ADMIN'].includes(user.role.trim().toUpperCase())
  const { data: hiddenSalesData, mutate: mutateHiddenSales } = useSWR<SalesData>(isPos && isSuperAdmin ? '/api/pos?hidden=1' : null, fetchApi)
  const products = catalogData?.products ?? []
  const categories = catalogData?.categories ?? []
  const units = catalogData?.units ?? []
  const sales = salesData?.sales ?? []
  const saveMasterRecord = async (kind: 'category' | 'unit', name: string) => {
    const response = await fetch('/api/catalog', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, name }) })
    const payload = await response.json()
    if (!response.ok || !payload.ok) throw new Error(payload.error?.message || 'Data katalog gagal disimpan.')
    await mutateCatalog()
  }
  const deleteMasterRecord = async (kind: 'category' | 'unit', name: string) => {
    const response = await fetch('/api/catalog', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, name }) })
    const payload = await response.json()
    if (!response.ok || !payload.ok) throw new Error(payload.error?.message || 'Data katalog gagal dihapus.')
    await mutateCatalog()
  }
  const deleteProduct = async (id: string) => {
    const response = await fetch('/api/catalog', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'product', id }) })
    const payload = await response.json()
    if (!response.ok || !payload.ok) throw new Error(payload.error?.message || 'Produk gagal dihapus.')
    await mutateCatalog()
  }
  const visible = useMemo(() => products.filter(p => p.name.toLowerCase().includes(query.toLowerCase()) || p.sku.toLowerCase().includes(query.toLowerCase())).filter(p => !isPos || category === 'Semua produk' || p.category === category), [products, query, category, isPos])
  const entries = Object.entries(cart).map(([id, qty]) => ({ product: products.find(p => p.id === id), qty })).filter((x): x is { product: Product; qty: number } => Boolean(x.product))
  const subtotal = entries.reduce((sum, row) => sum + row.product.price * row.qty, 0)
  const suggestedRounding = payment === 'Tunai' ? (Math.ceil(subtotal / 1000) * 1000) - subtotal : 0
  const cashRoundingAccepted = payment === 'Tunai' && cashRoundingChoice === 'accept'
  const cashRoundingAmount = cashRoundingAccepted ? suggestedRounding : 0
  useEffect(() => { setCashRoundingChoice(null) }, [subtotal])
  const total = subtotal + cashRoundingAmount
  const cashValue = Number(cash.replace(/\D/g, '')) || 0
  const tell = (text: string) => { setNotice(text); window.setTimeout(() => setNotice(''), 2800) }
  const addToCart = (id: string) => {
    if (!canCheckout) return
    setCart(current => ({ ...current, [id]: Math.min((current[id] || 0) + 1, products.find(p => p.id === id)?.stock || 1) }))
  }
  const openForm = (product?: Product) => {
    if (!canManageProducts) return
    setEditing(product || null)
    setPurchaseUnitDrafts(product?.purchaseUnits?.map(unit => ({ name: unit.name, factor: String(unit.factor) })) || [])
    setForm(product ? { name: product.name, sku: product.sku, category: product.category, price: String(product.price), cost: String(product.cost), stock: String(product.stock), min: String(product.min), unit: product.unit } : { name: '', sku: '', category: categories[0] || 'Sembako', price: '', cost: '', stock: '', min: '5', unit: units[0] || DEFAULT_PRODUCT_UNITS[0] })
    setModal(true)
  }
  const saveProduct = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!canManageProducts) return
    if (!form.name.trim() || !form.sku.trim() || Number(form.price) <= 0 || Number(form.stock) < 0 || !Number.isFinite(Number(form.cost)) || Number(form.cost) < 0) { tell('Lengkapi nama, SKU, harga, HPP, dan stok dengan benar.'); return }
    const convertedUnits = purchaseUnitDrafts.map(unit => ({ name: unit.name.trim(), factor: Number(unit.factor) }))
    const normalizedUnitNames = convertedUnits.map(unit => unit.name.toLowerCase())
    if (convertedUnits.some(unit => !unit.name || !isValidUnitConversionFactor(unit.factor) || unit.name.toLowerCase() === form.unit.trim().toLowerCase()) || new Set(normalizedUnitNames).size !== normalizedUnitNames.length) {
      tell('Nama dan isi kemasan harus valid, unik, dan berbeda dari satuan dasar. Isi maksimal 3 angka desimal.')
      return
    }
    try {
      const response = await fetch('/api/catalog', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'product', id: editing?.id, name: form.name.trim(), sku: form.sku.trim(), category: form.category, price: Number(form.price), cost: Number(form.cost) || 0, stock: editing ? editing.stock : Number(form.stock), min: Number(form.min) || 0, unit: form.unit, purchaseUnits: convertedUnits }),
      })
      const payload = await response.json()
      if (!response.ok || !payload.ok) throw new Error(payload.error?.message || 'Produk gagal disimpan.')
      await mutateCatalog()
      setModal(false)
      tell(editing ? 'Produk berhasil diperbarui.' : 'Produk berhasil ditambahkan.')
    } catch (error) {
      tell(error instanceof Error ? error.message : 'Produk gagal disimpan.')
    }
  }
  const checkout = async () => {
    if (!entries.length || checkoutPending) return
    if (payment === 'Tunai' && suggestedRounding > 0 && cashRoundingChoice === null) { tell('Pilih Setuju atau Tidak setuju untuk saran pembulatan tunai.'); return }
    if (payment === 'Tunai' && cashValue < total) { tell('Nominal pembayaran tunai belum mencukupi.'); return }
    setCheckoutPending(true)
    const customer = customerName.trim() || 'Pelanggan umum'
    const customerPhone = customerWhatsApp.trim()
    const requestData = { items: entries.map(({ product, qty }) => ({ productId: product.id, quantity: qty })), payment, cashReceived: payment === 'Tunai' ? cashValue : undefined, cashRoundingAccepted: payment === 'Tunai' && cashRoundingAccepted, customerName: customerName.trim(), customerPhone }
    const fingerprint = JSON.stringify(requestData)
    const key = checkoutRequest.current?.fingerprint === fingerprint ? checkoutRequest.current.key : crypto.randomUUID()
    checkoutRequest.current = { fingerprint, key }
    try {
      const response = await fetch('/api/pos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
        body: JSON.stringify(requestData),
      })
      const payload = await response.json()
      if (!response.ok || !payload.ok) throw new Error(payload.error?.message || 'Transaksi gagal disimpan.')
      const sale = payload.data.sale as Sale
      checkoutRequest.current = null
      setReceipt({ invoice: sale.invoice, date: sale.date, total: sale.total, cashRoundingAmount: sale.cashRoundingAmount ?? 0, payment: sale.payment, customerName: customer, customerPhone, items: entries })
      setCart({})
      setCash('')
      setCashRoundingChoice(null)
      setCustomerName('')
      setCustomerWhatsApp('')
      tell('Transaksi tersimpan di database. Stok dan riwayat penjualan diperbarui.')
      // Jangan tahan struk/feedback checkout menunggu refresh beberapa dataset yang lebih berat.
      void Promise.all([mutateCatalog(), canViewPosHistory ? mutateSales() : Promise.resolve()]).catch(() => {
        tell('Transaksi berhasil. Sebagian tampilan sedang disinkronkan dan akan diperbarui otomatis.')
      })
      void mutateCache('/api/orders').catch(() => undefined)
    } catch (error) {
      tell(error instanceof Error ? error.message : 'Transaksi gagal disimpan.')
    } finally {
      setCheckoutPending(false)
    }
  }
  const cancelSale = async (invoice: string, reason: string) => {
    const response = await fetch('/api/pos', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ invoice, reason }),
    })
    const payload = await response.json()
    if (!response.ok || !payload.ok) throw new Error(payload.error?.message || 'Transaksi gagal dibatalkan.')

    await Promise.all([
      mutateCache((key) => typeof key === 'string' && key.startsWith('/api/pos'), undefined, { revalidate: true }),
      mutateCache((key) => typeof key === 'string' && key.startsWith('/api/catalog'), undefined, { revalidate: true }),
    ])
    tell('Transaksi dibatalkan. Stok dan laporan sudah diperbarui.')
  }

  const hidePosSale = async (invoice: string, hidden: boolean) => {
    const response = await fetch('/api/pos/hide', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ invoice, hidden }),
    })
    const payload = await response.json()
    if (!response.ok || !payload.ok) throw new Error(payload.error?.message || 'Riwayat transaksi gagal diperbarui.')
    await Promise.all([mutateSales(), mutateHiddenSales()])
    tell(hidden ? 'Transaksi disembunyikan dari riwayat kasir.' : 'Transaksi dikembalikan ke riwayat aktif.')
  }
  const sendReceiptToWhatsApp = () => {
    if (!receipt) return
    const phone = toWhatsAppNumber(receipt.customerPhone)
    if (!isValidWhatsAppNumber(receipt.customerPhone)) {
      tell('Nomor WhatsApp belum valid. Gunakan nomor Indonesia seperti 08xxxxxxxxxx atau +628xxxxxxxxxx.')
      return
    }

    const subtotal = receipt.items.reduce((sum, item) => sum + item.product.price * item.qty, 0)
    const message = [
      '*TOSMART*',
      '*STRUK PEMBAYARAN*',
      '',
      '*PEMBAYARAN BERHASIL DITERIMA*',
      'Terima kasih. Transaksi Anda telah berhasil diproses.',
      '',
      '----------------------------------------',
      '*DETAIL TRANSAKSI*',
      '----------------------------------------',
      `Nomor transaksi : ${receipt.invoice}`,
      `Tanggal         : ${new Date(receipt.date).toLocaleString('id-ID', { dateStyle: 'long', timeStyle: 'short' })}`,
      `Pelanggan       : ${receipt.customerName}`,
      `Metode bayar    : ${receipt.payment}`,
      '',
      '----------------------------------------',
      '*RINCIAN PESANAN*',
      '----------------------------------------',
      ...receipt.items.flatMap(({ product, qty }) => [
        `* ${product.name}`,
        `  ${qty} x ${currency(product.price)} = ${currency(product.price * qty)}`
      ]),
      '',
      '----------------------------------------',
      `Subtotal                 : ${currency(subtotal)}`,
      ...(receipt.cashRoundingAmount > 0 ? [`Pembulatan tunai          : ${currency(receipt.cashRoundingAmount)}`] : []),
      '',
      '*TOTAL PEMBAYARAN DITERIMA*',
      `*${currency(receipt.total)}*`,
      '----------------------------------------',
      '',
      'Terima kasih telah berbelanja di Tosmart.',
      'Kami senang dapat melayani Anda.',
      '',
      '*TOSMART*',
      'Smart Shopping, Happy Living!',
      'Sampai jumpa pada kunjungan berikutnya.'
    ].join('\\n')
    const whatsappUrl = new URL(`https://wa.me/${phone}`)
    whatsappUrl.searchParams.set('text', message)
    window.open(whatsappUrl.toString(), '_blank', 'noopener,noreferrer')
  }
  if (!user || (!catalogData && !catalogError)) return <div className="app-loading">Menyiapkan Tosmart…</div>
  if (catalogError && !catalogData) return <div className="app-loading" role="alert"><p>{catalogError.message || 'Data katalog gagal dimuat.'}</p><button type="button" onClick={() => void mutateCatalog()}>Coba lagi</button></div>
  const title = isPos ? 'Kasir POS' : isCatalog ? 'Kategori & Master Data' : isInventory ? 'Produk & Inventori' : 'Manajemen produk'
  return <div className={`dashboard-app${sidebarCollapsed ? ' sidebar-collapsed' : ''}`}><AppSidebar open={menuOpen} onClose={() => setMenuOpen(false)} user={user} collapsed={sidebarCollapsed} onToggle={() => setSidebarCollapsed(current => !current)}/><div className="app-main"><Topbar user={user} onMenu={() => setMenuOpen(true)}/><main className={`dashboard-content phase-content ${isPos ? 'pos-content' : ''}`}>
    <div className="dashboard-heading phase-heading"><div><div className="breadcrumb"><Link href={getRoleHomePath(user.role)}>OPERASIONAL TOKO</Link><span>›</span><span>{title.toUpperCase()}</span></div><h1>{title}</h1><p>{isPos ? canCheckout ? 'Proses transaksi dengan cepat dan akurat.' : 'Cari dan lihat menu yang tersedia.' : isCatalog ? 'Kelola kategori dan data katalog tokomu.' : isInventory ? 'Kelola produk dan pantau persediaan stok dari satu tempat.' : 'Atur katalog, harga, dan ketersediaan produk.'}</p></div>{isPos ? canViewPosHistory && <a className="export-button" href="#pos-history-title" data-testid="pos-history-jump">Riwayat transaksi</a> : !isCatalog && canManageProducts && <button className="export-button" onClick={() => openForm()}><Plus size={15}/> Tambah produk</button>}</div>
    {isInventory && <div className="phase-three-subnav"><Link href="/inventory/adjustments">Penyesuaian stok</Link><Link href="/inventory/low-stock">Stok menipis</Link></div>}
    {isPos ? <div className="pos-layout"><section className="pos-catalog">{canSearchPos && <div className="pos-search"><Search size={17}/><input aria-label="Cari nama atau SKU produk" placeholder="Cari nama produk atau SKU…" value={query} onChange={e => setQuery(e.target.value)}/><Barcode size={18}/></div>}{(!canSearchPos || canCheckout) && <div className="pos-category-navigation">
                <div className="pos-categories" role="group" aria-label="Filter kategori produk">{['Semua produk', ...categories.filter(item => item !== TOSCO_CATEGORY)].map(item => <button key={item} aria-pressed={category === item} className={category === item ? 'selected' : ''} onClick={() => setCategory(item)}>{item}</button>)}</div>
                <button type="button" data-testid="pos-category-tosco" aria-pressed={category === TOSCO_CATEGORY} className={`pos-tosco-category ${category === TOSCO_CATEGORY ? 'selected' : ''}`} onClick={() => setCategory(TOSCO_CATEGORY)}>
                  <span className="pos-tosco-category-icon"><Coffee size={20}/></span>
                  <span className="pos-tosco-category-copy"><small>MENU KOPI PILIHAN</small><strong>Tosco</strong><span>{products.filter(product => product.category === TOSCO_CATEGORY).length} menu kopi tersedia</span></span>
                  <span className="pos-tosco-category-action">{category === TOSCO_CATEGORY ? 'Menu dipilih' : 'Lihat menu'}{category === TOSCO_CATEGORY ? <Check size={15}/> : <ArrowRight size={15}/>}</span>
                </button>
              </div>}<div className="pos-catalog-head"><div><b>Katalog produk</b><small>{visible.length} produk tersedia</small></div>{canSearchPos && <button onClick={() => setQuery('')}><SlidersHorizontal size={15}/> Atur</button>}</div><div className="pos-product-grid">{visible.map(p => <button className="pos-product-card" data-testid={p.category === TOSCO_CATEGORY ? `pos-product-tosco-${p.id}` : `pos-product-${p.id}`} data-coffee-tone={p.category === TOSCO_CATEGORY ? p.sku : undefined} key={p.id} onClick={() => addToCart(p.id)} disabled={!canCheckout || p.stock < 1}><span className={`pos-product-art ${p.color}`}><Package size={26}/><i className={`stock-status ${p.stock === 0 ? 'stock-status-out' : p.stock <= p.min ? 'stock-status-low' : 'stock-status-available'}`}>{p.stock === 0 ? 'Stok habis' : p.stock <= p.min ? 'Stok menipis' : 'Tersedia'}</i></span><span className="pos-product-name">{p.name}</span><small>{p.sku} · {p.stock} {p.unit}</small><b>{currency(p.price)}</b>{canCheckout && <span className="pos-add"><Plus size={15}/></span>}</button>)}</div></section>{canCheckout ? <aside className="pos-order panel"><div className="pos-order-head"><div><span className="order-label">TRANSAKSI BARU</span><h2>Pesanan saat ini</h2><small>{new Date().toLocaleDateString('id-ID', { dateStyle: 'full' })}</small></div><button aria-label="Kosongkan keranjang" onClick={() => setCart({})}><Trash2 size={16}/></button></div><div className="pos-customer-fields"><label htmlFor="pos-customer-name">Nama pembeli <span>Opsional</span><input id="pos-customer-name" name="customerName" autoComplete="name" maxLength={80} placeholder="Pelanggan umum" value={customerName} onChange={e => setCustomerName(e.target.value)}/></label><label htmlFor="pos-customer-whatsapp">Nomor WhatsApp <span>Opsional · awali dengan 08</span><input id="pos-customer-whatsapp" name="customerWhatsApp" type="tel" inputMode="tel" autoComplete="tel" maxLength={20} placeholder="08xxxxxxxxxx" value={customerWhatsApp} onChange={e => setCustomerWhatsApp(e.target.value)}/></label></div><div className="pos-cart-list">{entries.length ? entries.map(({product, qty}) => <div className="pos-cart-row" key={product.id}><span className={`mini-product ${product.color}`}><Package size={16}/></span><span className="cart-product-info"><b>{product.name}</b><small>{currency(product.price)}</small><span className="qty-controls"><button aria-label="Kurangi" onClick={() => setCart(c => { const n={...c}; if(n[product.id]<=1) delete n[product.id]; else n[product.id]--; return n })}><Minus size={12}/></button><b>{qty}</b><button aria-label="Tambah" onClick={() => addToCart(product.id)}><Plus size={12}/></button></span></span><strong>{currency(product.price * qty)}</strong><button aria-label={`Hapus ${product.name}`} className="remove-item" onClick={() => setCart(c => {const n={...c}; delete n[product.id]; return n})}><X size={14}/></button></div>) : <div className="pos-empty"><ShoppingCart size={23}/><b>Keranjang masih kosong</b><span>Pilih produk untuk memulai transaksi</span></div>}</div><div className="pos-totals"><div><span>Subtotal</span><b>{currency(subtotal)}</b></div><div className="total-line"><span>Total pembayaran</span><b>{currency(total)}</b></div></div><div className="pos-payment-label">Metode pembayaran</div><div className="pos-payments">{[{label:'Tunai', icon:Banknote}, {label:'QRIS',icon:QrCode}].map(({label,icon:Icon})=><button key={label} className={payment===label?'active':''} onClick={() => { setPayment(label); if(label !== 'Tunai') setCashRoundingChoice(null) }}><Icon size={16}/>{label}</button>)}</div>{payment==='Tunai'&&<div className="cash-entry"><label htmlFor="cash-value">Uang diterima</label><input id="cash-value" inputMode="numeric" placeholder="Masukkan nominal" value={cash ? Number(cash.replace(/\D/g, '')).toLocaleString('id-ID') : ''} onChange={e => setCash(e.target.value.replace(/\D/g, ''))}/><div className="cash-quick">{[50000,100000,200000].map(amount=><button key={amount} onClick={() => setCash(String(amount))}>{amount/1000} rb</button>)}</div>{cashRoundingAmount>0&&<small>Pembulatan tunai <b>{currency(cashRoundingAmount)}</b></small>}{cashValue>0&&<small>Kembalian <b>{currency(Math.max(0,cashValue-total))}</b></small>}</div>}{payment==='Tunai'&&suggestedRounding>0&&<section className="pos-cash-rounding" aria-label="Saran pembulatan tunai" style={{display:'grid',gap:12,marginTop:12,padding:13,border:'1px solid #e7d9ca',borderRadius:9,background:'#fffaf5'}}><div style={{display:'grid',gap:6}}><b style={{display:'block',color:'#493626',fontSize:12,fontWeight:750}}>Saran pembulatan tunai</b><small style={{display:'block',color:'#786b60',fontSize:10,lineHeight:1.5}}>Total belanja {currency(subtotal)} dapat dibulatkan menjadi <strong>{currency(subtotal+suggestedRounding)}</strong>.</small><small style={{display:'block',color:'#786b60',fontSize:10,lineHeight:1.5}}>Pendapatan pembulatan toko: <strong>{currency(suggestedRounding)}</strong></small></div><div className="pos-cash-rounding-actions" style={{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:8}}><button type="button" aria-pressed={cashRoundingChoice==='accept'} onClick={()=>setCashRoundingChoice('accept')} style={{display:'flex',minHeight:42,alignItems:'center',justifyContent:'center',padding:'9px 12px',border:cashRoundingChoice==='accept'?'2px solid #6b4728':'1px solid #d9c9b9',borderRadius:8,background:cashRoundingChoice==='accept'?'#6b4728':'#fff',color:cashRoundingChoice==='accept'?'#fff':'#6d5846',fontSize:11,fontWeight:750,cursor:'pointer'}}>✓ &nbsp; Setuju</button><button type="button" aria-pressed={cashRoundingChoice==='decline'} onClick={()=>setCashRoundingChoice('decline')} style={{display:'flex',minHeight:42,alignItems:'center',justifyContent:'center',padding:'9px 12px',border:cashRoundingChoice==='decline'?'2px solid #6b4728':'1px solid #d9c9b9',borderRadius:8,background:cashRoundingChoice==='decline'?'#f2e9e0':'#fff',color:'#6d5846',fontSize:11,fontWeight:750,cursor:'pointer'}}>✕ &nbsp; Tidak setuju</button></div>{cashRoundingChoice===null&&<small style={{color:'#8a6a4d',fontSize:9}}>Pilih salah satu sebelum menyelesaikan pembayaran.</small>}</section>}<button className="checkout-button" disabled={!entries.length || checkoutPending} onClick={checkout}><Check size={17}/> {checkoutPending ? 'Menyimpan transaksi…' : `Bayar ${currency(total)}`}</button><div className="pos-quick-actions"><button onClick={() => {if(entries.length){setCart({});tell('Pesanan dibatalkan.')}}}>Batalkan</button><button onClick={() => { if(heldCart){ setCart(heldCart); setHeldCart(null); tell('Pesanan tertahan dipulihkan.') } else if(entries.length){ setHeldCart(cart); setCart({}); tell('Pesanan disimpan sementara.') } }}>{heldCart ? 'Lanjutkan pesanan' : 'Tahan pesanan'}</button></div></aside> : <aside className="pos-order panel pos-readonly-note">
        <div className="pos-readonly-topline"><span className="pos-readonly-icon"><Eye size={20}/></span><span className="pos-readonly-badge"><span/> AKSES VIEW ONLY</span></div>
        <div className="pos-readonly-copy"><span className="order-label">MANAJEMEN TOKO</span><h2>Mode observasi POS</h2><p>Pantau katalog dan aktivitas kasir tanpa mengubah data atau memproses transaksi.</p></div>
        <div className="pos-readonly-features">
          <div><span className="pos-readonly-feature-icon"><Eye size={15}/></span><span><b>Lihat katalog produk</b><small>Harga, SKU, kategori, dan ketersediaan stok</small></span><Check size={15}/></div>
          {canSearchPos && <div><span className="pos-readonly-feature-icon"><SearchCheck size={15}/></span><span><b>Pencarian produk</b><small>Temukan produk berdasarkan nama atau SKU</small></span><Check size={15}/></div>}
          {canViewPosHistory && <div><span className="pos-readonly-feature-icon"><History size={15}/></span><span><b>Riwayat transaksi</b><small>Lihat transaksi dan detail struk yang tercatat</small></span><Check size={15}/></div>}
        </div>
        <div className="pos-readonly-security"><ShieldCheck size={17}/><span><b>Akses transaksi dilindungi</b><small>Checkout, pembayaran, dan pembatalan tidak tersedia untuk akun ini.</small></span><LockKeyhole size={14}/></div>
        {canViewPosHistory && <a className="pos-readonly-history-link" href="#pos-history-title">Buka riwayat transaksi <ArrowRight size={15}/></a>}
      </aside>}</div> : isCatalog ? <CatalogManager categories={categories} products={products} units={units} tell={tell} canManage={canManageCatalog} saveMasterRecord={saveMasterRecord} deleteMasterRecord={deleteMasterRecord}/> : <><div className="product-summary"><div><span>Total produk aktif</span><b>{products.filter(p=>p.status).length}</b></div><div><span>Perlu restock</span><b>{products.filter(p=>p.stock<=p.min).length}</b></div><div data-testid="inventory-value-tosco"><span>Nilai persediaan Tosco</span><b>{currency(products.filter(p=>p.category === TOSCO_CATEGORY).reduce((sum,p)=>sum+p.stock*p.cost,0))}</b></div><div data-testid="inventory-value-tosmart"><span>Nilai persediaan Tosmart</span><b>{currency(products.filter(p=>p.category !== TOSCO_CATEGORY).reduce((sum,p)=>sum+p.stock*p.cost,0))}</b></div></div><div className="panel product-table-panel"><div className="product-toolbar"><label className="product-search"><Search size={16}/><input placeholder="Cari nama atau SKU produk…" value={query} onChange={e=>setQuery(e.target.value)}/></label><select aria-label="Filter kategori" value={category} onChange={e=>setCategory(e.target.value)}><option>Semua produk</option>{categories.map(c=><option key={c}>{c}</option>)}</select><Link href="/catalog" className="master-link"><Tag size={15}/> Kategori</Link></div><div className="table-scroll"><table className="product-table"><thead><tr><th>PRODUK</th><th>SKU</th><th>KATEGORI</th><th>HARGA JUAL</th><th>HPP</th><th>STOK</th><th>STATUS</th><th/></tr></thead><tbody>{visible.filter(p=>category==='Semua produk'||p.category===category).map(p=><tr key={p.id}><td><span className="table-product"><i className={`mini-product ${p.color}`}><Package size={16}/></i><span><b>{p.name}</b><small>Satuan: {p.unit}</small></span></span></td><td>{p.sku}</td><td>{p.category}</td><td><b>{currency(p.price)}</b></td><td>{currency(p.cost)}</td><td><span className={p.stock<=p.min?'stock-pill low':'stock-pill'}>{p.stock} unit</span></td><td><span className={isInventory && p.stock<=p.min?'stock-pill low':'status-pill'}>{isInventory ? p.stock<=p.min?'Perlu restock':'Stok aman' : 'Aktif'}</span></td><td>{canManageProducts && <div className="table-actions"><button onClick={()=>openForm(p)}>Edit</button><button onClick={()=>{if(window.confirm(`Hapus ${p.name}?`)){void deleteProduct(p.id).then(()=>tell('Produk dihapus.')).catch(error=>tell(error instanceof Error?error.message:'Produk gagal dihapus.'))}}}>Hapus</button></div>}</td></tr>)}</tbody></table>{visible.length===0&&<div className="table-empty">Produk tidak ditemukan. Coba kata kunci lain.</div>}</div><div className="table-bottom">Menampilkan {visible.filter(p=>category==='Semua produk'||p.category===category).length} produk <span>Data tersimpan di database toko</span></div></div></>}
    {isPos && canViewPosHistory && <PosTransactionHistory sales={sales} products={products} canCancel={canCancelPos} onCancel={cancelSale} isSuperAdmin={isSuperAdmin} hiddenSales={hiddenSalesData?.sales ?? []} onHide={isSuperAdmin ? hidePosSale : undefined} />}
    {receipt&&<div className="phase-modal-backdrop receipt-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setReceipt(null)}}><section className="phase-modal receipt-modal" aria-labelledby="receipt-title" role="dialog" aria-modal="true"><div className="receipt-brand"><span className="receipt-brand-mark">T</span><span><b>Tosmart</b><small>STRUK TRANSAKSI</small></span></div><div className="receipt-success"><span><Check size={22}/></span><h2 id="receipt-title">Pembayaran berhasil</h2><p>Terima kasih sudah berbelanja di Tosmart.</p></div><div className="receipt-meta"><div className="receipt-details-grid"><div className="receipt-detail"><span>Nomor transaksi</span><b>{receipt.invoice}</b></div><div className="receipt-detail"><span>Nama pembeli</span><b>{receipt.customerName}</b></div><div className="receipt-detail"><span>Tanggal transaksi</span><b>{new Date(receipt.date).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}</b></div><div className="receipt-detail"><span>Metode pembayaran</span><b>{receipt.payment}</b></div></div><div className="receipt-recipient-card"><label htmlFor="receipt-whatsapp-number"><MessageCircle size={15}/> Nomor WhatsApp penerima</label><input id="receipt-whatsapp-number" type="tel" inputMode="tel" autoComplete="tel" placeholder="Contoh: 081234567890" value={receipt.customerPhone} onChange={event=>setReceipt(current=>current?{...current,customerPhone:event.target.value}:current)}/><small>Pastikan nomor tujuan sudah benar. WhatsApp akan terbuka dengan pesan struk yang siap dikirim.</small></div></div><div className="receipt-items" aria-label="Rincian pesanan">{receipt.items.map(({product,qty})=><div key={product.id}><span><b>{product.name} × {qty}</b><small>{currency(product.price)} per item</small></span><strong>{currency(product.price*qty)}</strong></div>)}</div><div className="receipt-total"><span>Total pembayaran diterima</span><b>{currency(receipt.total)}</b></div><div className="phase-modal-actions receipt-actions"><button type="button" onClick={()=>setReceipt(null)}>Tutup</button><button type="button" className="receipt-whatsapp-button" onClick={sendReceiptToWhatsApp}><MessageCircle size={15}/> Kirim ke WhatsApp</button><button type="button" className="export-button" onClick={()=>window.print()}><Printer size={15}/> Cetak struk</button></div></section></div>}
    {notice&&<div className="phase-toast" role="status"><Check size={16}/>{notice}</div>}
    {modal&&<div className="phase-modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setModal(false)}}><form className="phase-modal product-modal" onSubmit={saveProduct}><div className="phase-modal-head"><div><h2>{editing?'Edit produk':'Tambah produk'}</h2><p>Informasi produk dan persediaan</p></div><button type="button" aria-label="Tutup" onClick={()=>setModal(false)}><X size={18}/></button></div><div className="phase-form-grid"><label>Nama produk<input required value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label><label>SKU<input required value={form.sku} onChange={e=>setForm({...form,sku:e.target.value})}/></label><label>Kategori<select value={form.category} onChange={e=>setForm({...form,category:e.target.value})}>{categories.map(c=><option key={c}>{c}</option>)}</select></label><label>Satuan dasar (stok &amp; penjualan)<select disabled={Boolean(editing)} required value={form.unit} onChange={e=>setForm({...form,unit:e.target.value})}>{[...new Set([...units, ...(form.unit && !units.includes(form.unit) ? [form.unit] : [])])].map(unit=><option key={unit} value={unit}>{units.includes(unit) ? unit : `${unit} (satuan saat ini)`}</option>)}</select><small className="product-field-help">Stok, HPP, dan harga POS memakai satuan ini.{editing ? ' Satuan dasar dikunci setelah produk dibuat.' : ''}</small></label><fieldset className="product-unit-config full-field"><legend>Kemasan pembelian</legend><p>Atur ukuran kemasan untuk produk ini, misalnya 1 slop = 10 bungkus.</p><ProductPurchaseUnitsEditor stockUnit={form.unit} units={purchaseUnitDrafts} onChange={setPurchaseUnitDrafts}/></fieldset><label>Harga jual per {form.unit} (Rp)<input type="number" min="1" required value={form.price} onChange={e=>setForm({...form,price:e.target.value})}/></label><label>{editing ? `HPP rata-rata per ${form.unit} (Rp)` : `HPP awal per ${form.unit} (Rp)`}<input type="number" min="0" step="1" value={form.cost} onChange={e=>setForm({...form,cost:e.target.value})}/>{editing&&<small className="product-field-help">Koreksi ini mengubah nilai pokok seluruh stok. Penerimaan pembelian berikutnya menghitung HPP rata-rata baru.</small>}</label><label>{editing ? `Stok tersedia (${form.unit})` : `Stok awal (${form.unit})`}<input type="number" min="0" required readOnly={Boolean(editing)} value={form.stock} onChange={e=>setForm({...form,stock:e.target.value})}/>{editing&&<small className="product-field-help">Ubah saldo melalui penerimaan pembelian atau penyesuaian stok agar riwayatnya tercatat.</small>}</label><label>Stok minimum<input type="number" min="0" value={form.min} onChange={e=>setForm({...form,min:e.target.value})}/></label></div><div className="phase-modal-actions"><button type="button" onClick={()=>setModal(false)}>Batal</button><button type="submit" className="export-button"><Check size={15}/> Simpan produk</button></div></form></div>}
  </main></div></div>
}

function CatalogManager({ categories, products, units, tell, canManage, saveMasterRecord, deleteMasterRecord }: { categories:string[]; products:Product[]; units:string[]; tell:(s:string)=>void; canManage:boolean; saveMasterRecord:(kind:'category'|'unit',name:string)=>Promise<void>; deleteMasterRecord:(kind:'category'|'unit',name:string)=>Promise<void> }) {
 const [draft,setDraft]=useState(''); const [activeTab,setActiveTab]=useState('Kategori'); const [records,setRecords]=useState<string[]>([])
 const defaults:Record<string,string[]>={Kategori:categories,Satuan:units,Barcode:products.map(p=>`${p.sku} · ${p.name}`)}
 useEffect(()=>{setRecords(defaults[activeTab]||[]);setDraft('')},[activeTab,products,categories,units])
 const masters=[{name:'Kategori',icon:Boxes},{name:'Satuan',icon:SlidersHorizontal},{name:'Barcode',icon:Barcode}]
 const saveMasterRecords=(next:string[])=>setRecords(next)
 return <><div className="catalog-tabs">{masters.map(({name,icon:Icon})=><button key={name} className={activeTab===name?'active':''} onClick={()=>setActiveTab(name)}><Icon size={15}/>{name}</button>)}</div><section className="catalog-overview"><div className="panel catalog-main"><div className="catalog-header"><div><h2>{activeTab} produk</h2><p>{activeTab==='Satuan'?'Daftar ini digunakan bersama untuk satuan produk, inventori, dan pembelian.':'Kelola struktur katalog agar produk lebih mudah ditemukan.'}</p></div><span className="catalog-count">{activeTab==='Kategori'?categories.length:records.length} data</span></div>{activeTab==='Kategori'?<>{canManage && <form className="category-add" onSubmit={e=>{e.preventDefault();const value=draft.trim();if(!value){tell('Masukkan nama kategori terlebih dahulu.');return}if(categories.some(c=>c.toLowerCase()===value.toLowerCase())){tell('Kategori tersebut sudah ada.');return}void saveMasterRecord('category',value).then(()=>{setDraft('');tell('Kategori berhasil ditambahkan.')}).catch(error=>tell(error instanceof Error?error.message:'Kategori gagal disimpan.'))}}><input aria-label="Nama kategori baru" placeholder="Contoh: Frozen food" value={draft} onChange={e=>setDraft(e.target.value)}/><button type="submit" className="export-button"><Plus size={15}/> Tambah kategori</button></form>}<div className="category-list">{categories.map((name,index)=><div className="category-item" key={name}><span className={`category-mark category-mark-${index%5}`}><Tag size={17}/></span><span><b>{name}</b><small>{products.filter(p=>p.category===name).length} produk terdaftar</small></span>{canManage && <button onClick={()=>{if(window.confirm(`Hapus kategori ${name}?`)){void deleteMasterRecord('category',name).then(()=>tell('Kategori dihapus.')).catch(error=>tell(error instanceof Error?error.message:'Kategori gagal dihapus.'))}}}>Hapus</button>}</div>)}</div></>:<>{canManage && activeTab !== 'Barcode' && <form className="category-add" onSubmit={e=>{e.preventDefault();const value=draft.trim();if(!value)return;if(records.some(r=>r.toLowerCase()===value.toLowerCase())){tell(`${activeTab} tersebut sudah terdaftar.`);return}const kind=activeTab==='Kategori'?'category':'unit';void saveMasterRecord(kind,value).then(()=>{saveMasterRecords([value,...records]);setDraft('');tell(`${activeTab} berhasil ditambahkan.`)}).catch(error=>tell(error instanceof Error?error.message:`${activeTab} gagal disimpan.`))}}><input aria-label={`Tambah ${activeTab}`} placeholder={activeTab==='Barcode'?'Masukkan kode barcode atau SKU':'Masukkan nama '+activeTab.toLowerCase()} value={draft} onChange={e=>setDraft(e.target.value)}/><button type="submit" className="export-button"><Plus size={15}/> Tambah {activeTab.toLowerCase()}</button></form>}<div className="category-list">{records.map((record,index)=><div className="category-item" key={`${record}-${index}`}><span className={`category-mark category-mark-${index%5}`}>{activeTab==='Barcode'?<Barcode size={17}/>:<Tag size={17}/>}</span><span><b>{record}</b><small>{activeTab==='Barcode'?'Kode katalog produk':activeTab==='Satuan'?`${products.filter(product=>product.unit.toLowerCase()===record.toLowerCase()).length} produk menggunakan satuan ini`:`Data ${activeTab.toLowerCase()} aktif`}</small></span>{canManage && activeTab !== 'Barcode' && <button onClick={()=>{if(activeTab==='Satuan'&&products.some(product=>product.unit.toLowerCase()===record.toLowerCase())){tell(`Satuan ${record} masih digunakan produk. Ubah satuan produk terlebih dahulu.`);return}if(activeTab==='Satuan'&&records.length<=1){tell('Minimal satu satuan harus tersedia.');return}if(window.confirm(`Hapus ${record}?`)){void deleteMasterRecord('unit',record).then(()=>{saveMasterRecords(records.filter(item=>item!==record));tell(`${activeTab} dihapus.`)}).catch(error=>tell(error instanceof Error?error.message:`${activeTab} gagal dihapus.`))}}}>Hapus</button>}</div>)}</div></>}</div><aside className="panel catalog-aside"><span className="aside-icon"><Boxes size={19}/></span><h2>Katalog yang rapi, kasir yang lebih cepat.</h2><p>Kategori produk akan muncul otomatis di filter terminal POS. Kategori dan satuan disimpan ke database toko.</p><div><span>Produk terdaftar</span><b>{products.length}</b></div><div><span>Kategori aktif</span><b>{categories.length}</b></div><Link href="/inventory">Lihat semua produk <ArrowRight size={14}/></Link></aside></section></>
}