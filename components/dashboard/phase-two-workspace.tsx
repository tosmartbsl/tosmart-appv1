'use client'

import { useEffect, useMemo, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import Link from 'next/link'
import useSWR from 'swr'
import { Search, Plus, Minus, Trash2, ShoppingCart, CreditCard, Banknote, QrCode, Wallet, Check, Coffee, X, Package, Boxes, Tag, ArrowRight, Barcode, SlidersHorizontal, MessageCircle, Printer } from 'lucide-react'
import { AppSidebar, Topbar } from './dashboard-shell'
import { TOSCO_CATEGORY } from '@/lib/tosco'
import { DEFAULT_PRODUCT_UNITS, isValidUnitConversionFactor, type ProductPurchaseUnit } from '@/lib/product-units'
import { createClient } from '@/lib/supabase/client'
import { useAppUser } from '@/lib/auth/use-app-user'
import { featureForPath, hasFeatureAccess } from '@/lib/auth/permissions'
import { fetchCatalogData, fetchSales, type CatalogProduct, type SaleRecord } from '@/lib/data/tosmart-data'
import ProductPurchaseUnitsEditor, { type PurchaseUnitDraft } from './product-purchase-units-editor'
import PosTransactionHistory from './pos-transaction-history'

type Product = CatalogProduct
type Sale = SaleRecord
type User = { id: string; name: string; email: string; role: string }
const currency = (n: number) => `Rp ${n.toLocaleString('id-ID')}`
const toWhatsAppNumber = (value: string) => {
  const digits = value.replace(/\D/g, '')
  if (digits.startsWith('00')) return digits.slice(2)
  if (digits.startsWith('62')) return digits
  return `62${digits.replace(/^0/, '')}`
}
export default function PhaseTwoWorkspace() {
  const pathname = usePathname()
  const router = useRouter()
  const { user, isLoading: authLoading } = useAppUser()
  const [menuOpen, setMenuOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const { data: catalogData, error: catalogError, isLoading: catalogLoading, mutate: refreshCatalog } = useSWR<Awaited<ReturnType<typeof fetchCatalogData>>>(user ? 'tosmart:catalog' : null, fetchCatalogData, { shouldRetryOnError: false })
  const { data: sales = [], mutate: refreshSales } = useSWR<SaleRecord[]>(user ? 'tosmart:sales' : null, fetchSales, { shouldRetryOnError: false })
  const products = (catalogData?.products || []) as Product[]
  const categories = catalogData?.categories || []
  const units = catalogData?.units.length ? catalogData.units : DEFAULT_PRODUCT_UNITS
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('Semua produk')
  const [cart, setCart] = useState<Record<number, number>>({})
  const [payment, setPayment] = useState('Tunai')
  const [cash, setCash] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [customerWhatsApp, setCustomerWhatsApp] = useState('')
  const [notice, setNotice] = useState('')
  const [heldCart, setHeldCart] = useState<Record<number, number> | null>(null)
  const [receipt, setReceipt] = useState<{ invoice: string; date: string; total: number; payment: string; customerName: string; customerPhone: string; items: { product: Product; qty: number }[] } | null>(null)
  const [modal, setModal] = useState(false)
  const [editing, setEditing] = useState<Product | null>(null)
  const [form, setForm] = useState({ name: '', sku: '', category: 'Sembako', price: '', cost: '', stock: '', min: '5', unit: DEFAULT_PRODUCT_UNITS[0] })
  const [purchaseUnitDrafts, setPurchaseUnitDrafts] = useState<PurchaseUnitDraft[]>([])
  const isPos = pathname === '/pos'
  const isCatalog = pathname === '/catalog'
  const isInventory = pathname === '/inventory'
  const feature = featureForPath(pathname)
  const routeAllowed = Boolean(user && (!feature || hasFeatureAccess(user.role, feature)))
  const canTransact = Boolean(user && hasFeatureAccess(user.role, 'pos', 'all'))
  const canManageProducts = Boolean(user && (hasFeatureAccess(user.role, 'inventory', 'all') || hasFeatureAccess(user.role, 'catalog', 'all')))
  const canManageCatalog = Boolean(user && hasFeatureAccess(user.role, 'catalog', 'all'))

  useEffect(() => {
    if (!authLoading && !user) router.replace('/login')
    else if (user && feature && !routeAllowed) router.replace(hasFeatureAccess(user.role, 'dashboard') ? '/dashboard' : '/orders')
  }, [authLoading, user, feature, routeAllowed, router])
  const visible = useMemo(() => products.filter(p => p.name.toLowerCase().includes(query.toLowerCase()) || p.sku.toLowerCase().includes(query.toLowerCase())).filter(p => !isPos || category === 'Semua produk' || p.category === category), [products, query, category, isPos])
  const entries = Object.entries(cart).map(([id, qty]) => ({ product: products.find(p => p.id === Number(id)), qty })).filter((x): x is { product: Product; qty: number } => Boolean(x.product))
  const subtotal = entries.reduce((sum, row) => sum + row.product.price * row.qty, 0)
  const total = subtotal
  const cashValue = Number(cash.replace(/\D/g, '')) || 0
  const tell = (text: string) => { setNotice(text); window.setTimeout(() => setNotice(''), 2800) }
  const addToCart = (id: number) => setCart(current => ({ ...current, [id]: Math.min((current[id] || 0) + 1, products.find(p => p.id === id)?.stock || 1) }))
  const openForm = (product?: Product) => {
    setEditing(product || null)
    setPurchaseUnitDrafts(product?.purchaseUnits?.map(unit => ({ name: unit.name, factor: String(unit.factor) })) || [])
    setForm(product ? { name: product.name, sku: product.sku, category: product.category, price: String(product.price), cost: String(product.cost), stock: String(product.stock), min: String(product.min), unit: product.unit } : { name: '', sku: '', category: categories[0] || 'Sembako', price: '', cost: '', stock: '', min: '5', unit: units[0] || DEFAULT_PRODUCT_UNITS[0] })
    setModal(true)
  }
  const saveProduct = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!canManageProducts) { tell('Kamu tidak memiliki akses untuk mengubah produk.'); return }
    if (!form.name.trim() || !form.sku.trim() || Number(form.price) <= 0 || Number(form.stock) < 0 || !Number.isFinite(Number(form.cost)) || Number(form.cost) < 0) { tell('Lengkapi nama, SKU, harga, HPP, dan stok dengan benar.'); return }
    const convertedUnits = purchaseUnitDrafts.map(unit => ({ name: unit.name.trim(), factor: Number(unit.factor) }))
    const normalizedUnitNames = convertedUnits.map(unit => unit.name.toLowerCase())
    if (convertedUnits.some(unit => !unit.name || !isValidUnitConversionFactor(unit.factor) || unit.name.toLowerCase() === form.unit.trim().toLowerCase()) || new Set(normalizedUnitNames).size !== normalizedUnitNames.length) {
      tell('Nama dan isi kemasan harus valid, unik, dan berbeda dari satuan dasar. Isi maksimal 3 angka desimal.')
      return
    }
    if(products.some(p=>p.sku.toLowerCase()===form.sku.trim().toLowerCase()&&p.id!==editing?.id)){tell('SKU sudah digunakan produk lain.');return}
    const categoryId = catalogData?.categoryRows.find(item => item.name === form.category)?.id
    if (!categoryId) { tell('Kategori produk tidak ditemukan. Muat ulang katalog lalu coba kembali.'); return }
    const productValues = { name: form.name.trim(), sku: form.sku.trim(), category_id: categoryId, price: Number(form.price), cost: Number(form.cost) || 0, min_stock: Number(form.min) || 0, active: true, color: editing?.color || 'rice', unit: form.unit }
    const supabase = createClient()
    let productId = editing?.id
    try {
      if (editing) {
        const { error } = await supabase.from('products').update(productValues).eq('id', editing.id)
        if (error) throw error
      } else {
        const { data, error } = await supabase.from('products').insert({ ...productValues, stock: Number(form.stock) }).select('id').single()
        if (error) throw error
        productId = Number(data.id)
      }

      const { data: existingUnits, error: unitReadError } = await supabase.from('product_purchase_units').select('id, name').eq('product_id', productId!)
      if (unitReadError) throw unitReadError
      if (convertedUnits.length) {
        const { error } = await supabase.from('product_purchase_units').upsert(convertedUnits.map(unit => ({ product_id: productId!, name: unit.name, factor: unit.factor })), { onConflict: 'product_id,name' })
        if (error) throw error
      }
      const removedUnits = (existingUnits || []).filter(unit => !normalizedUnitNames.includes(unit.name.toLowerCase()))
      for (const unit of removedUnits) {
        const { error } = await supabase.from('product_purchase_units').delete().eq('id', unit.id)
        if (error) throw error
      }
      await refreshCatalog()
      setModal(false)
      tell(editing ? 'Produk berhasil diperbarui.' : 'Produk berhasil ditambahkan.')
    } catch (cause) {
      tell(cause instanceof Error && cause.message.toLowerCase().includes('duplicate') ? 'SKU atau satuan sudah digunakan.' : 'Produk tidak dapat disimpan. Periksa akses dan data lalu coba kembali.')
    }
  }
  const checkout = async () => {
    if (!canTransact) { tell('Role akun ini hanya dapat mencari produk di POS.'); return }
    if (!entries.length) return
    if (payment === 'Tunai' && cashValue < total) { tell('Nominal pembayaran tunai belum mencukupi.'); return }
    const customer = customerName.trim() || 'Pelanggan umum'
    const customerPhone = customerWhatsApp.trim()
    try {
      const { data, error } = await createClient().rpc('record_sale', {
        p_items: entries.map(({ product, qty }) => ({ product_id: product.id, quantity: qty })),
        p_payment: payment,
        p_cash_received: payment === 'Tunai' ? cashValue : undefined,
        p_customer_name: customer,
        p_customer_phone: customerPhone,
      })
      if (error) throw error
      const savedSale = data as { id: number; invoice: string; total: number; created_at: string }
      const date = savedSale.created_at
      const saleTotal = Number(savedSale.total)
      setReceipt({ invoice: savedSale.invoice, date, total: saleTotal, payment, customerName: customer, customerPhone, items: entries })
      setCart({})
      setCash('')
      setCustomerName('')
      setCustomerWhatsApp('')
      await Promise.all([refreshCatalog(), refreshSales()])
      tell('Transaksi tersimpan. Stok dan riwayat penjualan telah diperbarui.')
    } catch (cause) {
      const message = cause instanceof Error ? cause.message.toLowerCase() : ''
      tell(message.includes('stok') ? 'Stok berubah atau tidak mencukupi. Muat ulang katalog lalu coba kembali.' : message.includes('akses') ? 'Role akun ini tidak memiliki akses transaksi.' : 'Transaksi tidak dapat disimpan. Coba kembali.')
    }
  }
  const sendReceiptToWhatsApp = () => {
    if (!receipt) return
    const phone = toWhatsAppNumber(receipt.customerPhone)
    if (phone.length < 8 || phone.length > 15) { tell('Nomor WhatsApp belum valid. Isi nomor dengan format 08 atau +62.'); return }
    const message = [
      `Halo ${receipt.customerName}, berikut struk transaksi Tosmart.`,
      `No. transaksi: ${receipt.invoice}`,
      `Tanggal: ${new Date(receipt.date).toLocaleString('id-ID')}`,
      '',
      ...receipt.items.map(({ product, qty }) => `${product.name} × ${qty}: ${currency(product.price * qty)}`),
      '',
      `Total dibayar: ${currency(receipt.total)}`,
      `Metode pembayaran: ${receipt.payment}`,
    ].join('\n')
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer')
  }
  if (authLoading || catalogLoading || !user || !routeAllowed) return <div className="app-loading">Menyiapkan Tosmart…</div>
  const title = isPos ? 'Kasir POS' : isCatalog ? 'Kategori & Master Data' : isInventory ? 'Produk & Inventori' : 'Manajemen produk'
  return <div className={`dashboard-app${sidebarCollapsed ? ' sidebar-collapsed' : ''}`}><AppSidebar open={menuOpen} onClose={() => setMenuOpen(false)} user={user} collapsed={sidebarCollapsed} onToggle={() => setSidebarCollapsed(current => !current)}/><div className="app-main"><Topbar user={user} onMenu={() => setMenuOpen(true)}/><main className={`dashboard-content phase-content ${isPos ? 'pos-content' : ''}`}>
    <div className="dashboard-heading phase-heading"><div><div className="breadcrumb"><Link href="/dashboard">OPERASIONAL TOKO</Link><span>›</span><span>{title.toUpperCase()}</span></div><h1>{title}</h1><p>{isPos ? canTransact ? 'Proses transaksi dengan cepat dan akurat.' : 'Cari menu produk yang tersedia di toko.' : isCatalog ? 'Kelola kategori dan data katalog tokomu.' : isInventory ? 'Kelola produk dan pantau persediaan stok dari satu tempat.' : 'Atur katalog, harga, dan ketersediaan produk.'}</p></div>{isPos ? canTransact ? <a className="export-button" href="#pos-history-title" data-testid="pos-history-jump">Riwayat transaksi</a> : null : !isCatalog && canManageProducts && <button className="export-button" onClick={() => openForm()}><Plus size={15}/> Tambah produk</button>}</div>
    {isInventory && <div className="phase-three-subnav"><Link href="/inventory/adjustments">Penyesuaian stok</Link><Link href="/inventory/low-stock">Stok menipis</Link></div>}
    {isPos ? <div className="pos-layout"><section className="pos-catalog"><div className="pos-search"><Search size={17}/><input aria-label="Cari nama atau SKU produk" placeholder="Cari nama produk atau SKU…" value={query} onChange={e => setQuery(e.target.value)}/><Barcode size={18}/></div><div className="pos-category-navigation">
                <div className="pos-categories" role="group" aria-label="Filter kategori produk">{['Semua produk', ...categories.filter(item => item !== TOSCO_CATEGORY)].map(item => <button key={item} aria-pressed={category === item} className={category === item ? 'selected' : ''} onClick={() => setCategory(item)}>{item}</button>)}</div>
                <button type="button" data-testid="pos-category-tosco" aria-pressed={category === TOSCO_CATEGORY} className={`pos-tosco-category ${category === TOSCO_CATEGORY ? 'selected' : ''}`} onClick={() => setCategory(TOSCO_CATEGORY)}>
                  <span className="pos-tosco-category-icon"><Coffee size={20}/></span>
                  <span className="pos-tosco-category-copy"><small>MENU KOPI PILIHAN</small><strong>Tosco</strong><span>{products.filter(product => product.category === TOSCO_CATEGORY).length} menu kopi tersedia</span></span>
                  <span className="pos-tosco-category-action">{category === TOSCO_CATEGORY ? 'Menu dipilih' : 'Lihat menu'}{category === TOSCO_CATEGORY ? <Check size={15}/> : <ArrowRight size={15}/>}</span>
                </button>
              </div><div className="pos-catalog-head"><div><b>Katalog produk</b><small>{visible.length} produk tersedia</small></div><button onClick={() => setQuery('')}><SlidersHorizontal size={15}/> Atur</button></div><div className="pos-product-grid">{visible.map(p => <button className="pos-product-card" data-testid={p.category === TOSCO_CATEGORY ? `pos-product-tosco-${p.id}` : `pos-product-${p.id}`} data-coffee-tone={p.category === TOSCO_CATEGORY ? p.sku : undefined} key={p.id} onClick={() => addToCart(p.id)} disabled={p.stock < 1 || !canTransact}><span className={`pos-product-art ${p.color}`}><Package size={26}/><i className={`stock-status ${p.stock === 0 ? 'stock-status-out' : p.stock <= p.min ? 'stock-status-low' : 'stock-status-available'}`}>{p.stock === 0 ? 'Stok habis' : p.stock <= p.min ? 'Stok menipis' : 'Tersedia'}</i></span><span className="pos-product-name">{p.name}</span><small>{p.sku} · {p.stock} {p.unit}</small><b>{currency(p.price)}</b><span className="pos-add"><Plus size={15}/></span></button>)}</div></section><aside className="pos-order panel" hidden={!canTransact}><div className="pos-order-head"><div><span className="order-label">TRANSAKSI BARU</span><h2>Pesanan saat ini</h2><small>{new Date().toLocaleDateString('id-ID', { dateStyle: 'full' })}</small></div><button aria-label="Kosongkan keranjang" onClick={() => setCart({})}><Trash2 size={16}/></button></div><div className="pos-customer-fields"><label htmlFor="pos-customer-name">Nama pembeli <span>Opsional</span><input id="pos-customer-name" name="customerName" autoComplete="name" maxLength={80} placeholder="Pelanggan umum" value={customerName} onChange={e => setCustomerName(e.target.value)}/></label><label htmlFor="pos-customer-whatsapp">Nomor WhatsApp <span>Opsional · awali dengan 08</span><input id="pos-customer-whatsapp" name="customerWhatsApp" type="tel" inputMode="tel" autoComplete="tel" maxLength={20} placeholder="08xxxxxxxxxx" value={customerWhatsApp} onChange={e => setCustomerWhatsApp(e.target.value)}/></label></div><div className="pos-cart-list">{entries.length ? entries.map(({product, qty}) => <div className="pos-cart-row" key={product.id}><span className={`mini-product ${product.color}`}><Package size={16}/></span><span className="cart-product-info"><b>{product.name}</b><small>{currency(product.price)}</small><span className="qty-controls"><button aria-label="Kurangi" onClick={() => setCart(c => { const n={...c}; if(n[product.id]<=1) delete n[product.id]; else n[product.id]--; return n })}><Minus size={12}/></button><b>{qty}</b><button aria-label="Tambah" onClick={() => addToCart(product.id)}><Plus size={12}/></button></span></span><strong>{currency(product.price * qty)}</strong><button aria-label={`Hapus ${product.name}`} className="remove-item" onClick={() => setCart(c => {const n={...c}; delete n[product.id]; return n})}><X size={14}/></button></div>) : <div className="pos-empty"><ShoppingCart size={23}/><b>Keranjang masih kosong</b><span>Pilih produk untuk memulai transaksi</span></div>}</div><div className="pos-totals"><div><span>Subtotal</span><b>{currency(subtotal)}</b></div><div className="total-line"><span>Total pembayaran</span><b>{currency(total)}</b></div></div><div className="pos-payment-label">Metode pembayaran</div><div className="pos-payments">{[{label:'Tunai', icon:Banknote}, {label:'QRIS',icon:QrCode}].map(({label,icon:Icon})=><button key={label} className={payment===label?'active':''} onClick={() => setPayment(label)}><Icon size={16}/>{label}</button>)}</div>{payment==='Tunai'&&<div className="cash-entry"><label htmlFor="cash-value">Uang diterima</label><input id="cash-value" inputMode="numeric" placeholder="Masukkan nominal" value={cash ? Number(cash.replace(/\D/g, '')).toLocaleString('id-ID') : ''} onChange={e => setCash(e.target.value.replace(/\D/g, ''))}/><div className="cash-quick">{[50000,100000,200000].map(amount=><button key={amount} onClick={() => setCash(String(amount))}>{amount/1000} rb</button>)}</div>{cashValue>0&&<small>Kembalian <b>{currency(Math.max(0,cashValue-total))}</b></small>}</div>}<button className="checkout-button" disabled={!entries.length} onClick={checkout}><Check size={17}/> Bayar {currency(total)}</button><div className="pos-quick-actions"><button onClick={() => {if(entries.length){setCart({});tell('Pesanan dibatalkan.')}}}>Batalkan</button><button onClick={() => { if(heldCart){ setCart(heldCart); setHeldCart(null); tell('Pesanan tertahan dipulihkan.') } else if(entries.length){ setHeldCart(cart); setCart({}); tell('Pesanan disimpan sementara.') } }}>{heldCart ? 'Lanjutkan pesanan' : 'Tahan pesanan'}</button></div></aside></div> : isCatalog ? <CatalogManager categories={categories} products={products} units={units} barcodes={catalogData?.barcodes || []} canManage={canManageCatalog} onRefresh={refreshCatalog} tell={tell}/> : <><div className="product-summary"><div><span>Total produk aktif</span><b>{products.filter(p=>p.status).length}</b></div><div><span>Perlu restock</span><b>{products.filter(p=>p.stock<=p.min).length}</b></div><div><span>Nilai persediaan</span><b>{currency(products.reduce((s,p)=>s+p.stock*p.cost,0))}</b></div></div><div className="panel product-table-panel"><div className="product-toolbar"><label className="product-search"><Search size={16}/><input placeholder="Cari nama atau SKU produk…" value={query} onChange={e=>setQuery(e.target.value)}/></label><select aria-label="Filter kategori" value={category} onChange={e=>setCategory(e.target.value)}><option>Semua produk</option>{categories.map(c=><option key={c}>{c}</option>)}</select><Link href="/catalog" className="master-link"><Tag size={15}/> Kategori</Link></div><div className="table-scroll"><table className="product-table"><thead><tr><th>PRODUK</th><th>SKU</th><th>KATEGORI</th><th>HARGA JUAL</th><th>HPP</th><th>STOK</th><th>STATUS</th><th/></tr></thead><tbody>{visible.filter(p=>category==='Semua produk'||p.category===category).map(p=><tr key={p.id}><td><span className="table-product"><i className={`mini-product ${p.color}`}><Package size={16}/></i><span><b>{p.name}</b><small>Satuan: {p.unit}</small></span></span></td><td>{p.sku}</td><td>{p.category}</td><td><b>{currency(p.price)}</b></td><td>{currency(p.cost)}</td><td><span className={p.stock<=p.min?'stock-pill low':'stock-pill'}>{p.stock} unit</span></td><td><span className={isInventory && p.stock<=p.min?'stock-pill low':'status-pill'}>{isInventory ? p.stock<=p.min?'Perlu restock':'Stok aman' : 'Aktif'}</span></td><td><div className="table-actions"><button disabled={!canManageProducts} onClick={()=>openForm(p)}>Edit</button><button disabled={!canManageProducts} onClick={async()=>{if(window.confirm(`Hapus ${p.name}? Produk yang masih terikat pesanan pembelian tidak dapat dihapus.`)){const {error}=await createClient().from('products').delete().eq('id',p.id);if(error){tell('Produk tidak dapat dihapus karena masih digunakan atau akses ditolak.');return}await refreshCatalog();tell('Produk berhasil dihapus.')}}}>Hapus</button></div></td></tr>)}</tbody></table>{visible.length===0&&<div className="table-empty">Produk tidak ditemukan. Coba kata kunci lain.</div>}</div><div className="table-bottom">Menampilkan {visible.filter(p=>category==='Semua produk'||p.category===category).length} produk <span>Data tersimpan di database</span></div></div></>}
    {catalogError && <p className="auth-error" role="alert">Data katalog tidak dapat dimuat dari database. Coba muat ulang halaman.</p>}
    {isPos && canTransact && <PosTransactionHistory sales={sales as Sale[]} products={products} />}
    {receipt&&<div className="phase-modal-backdrop receipt-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setReceipt(null)}}><section className="phase-modal receipt-modal" aria-labelledby="receipt-title" role="dialog" aria-modal="true"><div className="receipt-brand"><span className="receipt-brand-mark">T</span><span><b>Tosmart</b><small>STRUK TRANSAKSI</small></span></div><div className="receipt-success"><span><Check size={22}/></span><h2 id="receipt-title">Pembayaran berhasil</h2><p>Terima kasih sudah berbelanja di Tosmart.</p></div><div className="receipt-meta"><span>Nomor transaksi</span><b>{receipt.invoice}</b><span>Nama pembeli</span><b>{receipt.customerName}</b>{receipt.customerPhone&&<><span>WhatsApp</span><b>{receipt.customerPhone}</b></>}<span>Tanggal</span><b>{new Date(receipt.date).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}</b><span>Metode pembayaran</span><b>{receipt.payment}</b></div><div className="receipt-items" aria-label="Rincian pesanan">{receipt.items.map(({product,qty})=><div key={product.id}><span><b>{product.name} × {qty}</b><small>{currency(product.price)} per item</small></span><strong>{currency(product.price*qty)}</strong></div>)}</div><div className="receipt-total"><span>Total dibayar</span><b>{currency(receipt.total)}</b></div><div className="phase-modal-actions receipt-actions"><button type="button" onClick={()=>setReceipt(null)}>Tutup</button><button type="button" className="receipt-whatsapp-button" onClick={sendReceiptToWhatsApp}><MessageCircle size={15}/> Kirim ke WhatsApp</button><button type="button" className="export-button" onClick={()=>window.print()}><Printer size={15}/> Cetak struk</button></div></section></div>}
    {notice&&<div className="phase-toast" role="status"><Check size={16}/>{notice}</div>}
    {modal&&<div className="phase-modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setModal(false)}}><form className="phase-modal product-modal" onSubmit={saveProduct}><div className="phase-modal-head"><div><h2>{editing?'Edit produk':'Tambah produk'}</h2><p>Informasi produk dan persediaan</p></div><button type="button" aria-label="Tutup" onClick={()=>setModal(false)}><X size={18}/></button></div><div className="phase-form-grid"><label>Nama produk<input required value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label><label>SKU<input required value={form.sku} onChange={e=>setForm({...form,sku:e.target.value})}/></label><label>Kategori<select value={form.category} onChange={e=>setForm({...form,category:e.target.value})}>{categories.map(c=><option key={c}>{c}</option>)}</select></label><label>Satuan dasar (stok &amp; penjualan)<select disabled={Boolean(editing)} required value={form.unit} onChange={e=>setForm({...form,unit:e.target.value})}>{[...new Set([...units, ...(form.unit && !units.includes(form.unit) ? [form.unit] : [])])].map(unit=><option key={unit} value={unit}>{units.includes(unit) ? unit : `${unit} (satuan saat ini)`}</option>)}</select><small className="product-field-help">Stok, HPP, dan harga POS memakai satuan ini.{editing ? ' Satuan dasar dikunci setelah produk dibuat.' : ''}</small></label><fieldset className="product-unit-config full-field"><legend>Kemasan pembelian</legend><p>Atur ukuran kemasan untuk produk ini, misalnya 1 slop = 10 bungkus.</p><ProductPurchaseUnitsEditor stockUnit={form.unit} units={purchaseUnitDrafts} onChange={setPurchaseUnitDrafts}/></fieldset><label>Harga jual per {form.unit} (Rp)<input type="number" min="1" required value={form.price} onChange={e=>setForm({...form,price:e.target.value})}/></label><label>{editing ? `HPP rata-rata per ${form.unit} (Rp)` : `HPP awal per ${form.unit} (Rp)`}<input type="number" min="0" step="1" value={form.cost} onChange={e=>setForm({...form,cost:e.target.value})}/>{editing&&<small className="product-field-help">Koreksi ini mengubah nilai pokok seluruh stok. Penerimaan pembelian berikutnya menghitung HPP rata-rata baru.</small>}</label><label>{editing ? `Stok tersedia (${form.unit})` : `Stok awal (${form.unit})`}<input type="number" min="0" required readOnly={Boolean(editing)} value={form.stock} onChange={e=>setForm({...form,stock:e.target.value})}/>{editing&&<small className="product-field-help">Ubah saldo melalui penerimaan pembelian atau penyesuaian stok agar riwayatnya tercatat.</small>}</label><label>Stok minimum<input type="number" min="0" value={form.min} onChange={e=>setForm({...form,min:e.target.value})}/></label></div><div className="phase-modal-actions"><button type="button" onClick={()=>setModal(false)}>Batal</button><button type="submit" className="export-button"><Check size={15}/> Simpan produk</button></div></form></div>}
  </main></div></div>
}

function CatalogManager({ categories, products, units, barcodes, canManage, onRefresh, tell }: { categories:string[]; products:Product[]; units:string[]; barcodes:{id:number;value:string}[]; canManage:boolean; onRefresh:()=>Promise<unknown>; tell:(s:string)=>void }) {
 const [draft,setDraft]=useState(''); const [activeTab,setActiveTab]=useState('Kategori'); const [records,setRecords]=useState<string[]>([])
 const barcodeValues=useMemo(()=>barcodes.map(barcode=>barcode.value),[barcodes])
 useEffect(()=>{if(activeTab==='Satuan')setRecords(units);else if(activeTab==='Barcode')setRecords(barcodeValues);setDraft('')},[activeTab,units,barcodeValues])
 const masters=[{name:'Kategori',icon:Boxes},{name:'Satuan',icon:SlidersHorizontal},{name:'Barcode',icon:Barcode}]
 const saveMasterRecords=async(next:string[]):Promise<boolean>=>{if(!canManage){tell('Akses katalog hanya untuk role Admin dan Super Admin.');return false}const supabase=createClient();try{if(activeTab==='Satuan'){for(const name of next.filter(value=>!units.includes(value))){const {error}=await supabase.from('product_units').insert({name});if(error)throw error}for(const name of units.filter(value=>!next.includes(value))){const {error}=await supabase.from('product_units').delete().eq('name',name);if(error)throw error}}else if(activeTab==='Barcode'){for(const value of next.filter(item=>!barcodeValues.includes(item))){const {error}=await supabase.from('catalog_barcodes').insert({value});if(error)throw error}for(const value of barcodeValues.filter(item=>!next.includes(item))){const {error}=await supabase.from('catalog_barcodes').delete().eq('value',value);if(error)throw error}}await onRefresh();return true}catch{tell(`Data ${activeTab.toLowerCase()} tidak dapat disimpan. Periksa penggunaan satuan atau barcode.`);return false}}
 return <><div className="catalog-tabs">{masters.map(({name,icon:Icon})=><button key={name} className={activeTab===name?'active':''} onClick={()=>setActiveTab(name)}><Icon size={15}/>{name}</button>)}</div><section className="catalog-overview"><div className="panel catalog-main"><div className="catalog-header"><div><h2>{activeTab} produk</h2><p>{activeTab==='Satuan'?'Daftar ini digunakan bersama untuk satuan produk, inventori, dan pembelian.':'Kelola struktur katalog agar produk lebih mudah ditemukan.'}</p></div><span className="catalog-count">{activeTab==='Kategori'?categories.length:records.length} data</span></div>{activeTab==='Kategori'?<><form className="category-add" onSubmit={async e=>{e.preventDefault();const value=draft.trim();if(!canManage){tell('Akses kategori hanya untuk role Admin dan Super Admin.');return}if(!value){tell('Masukkan nama kategori terlebih dahulu.');return}if(categories.some(c=>c.toLowerCase()===value.toLowerCase())){tell('Kategori tersebut sudah ada.');return}const {error}=await createClient().from('categories').insert({name:value});if(error){tell('Kategori tidak dapat disimpan.');return}await onRefresh();setDraft('');tell('Kategori berhasil ditambahkan.')}}><input aria-label="Nama kategori baru" placeholder="Contoh: Frozen food" disabled={!canManage} value={draft} onChange={e=>setDraft(e.target.value)}/><button type="submit" className="export-button" disabled={!canManage}><Plus size={15}/> Tambah kategori</button></form><div className="category-list">{categories.map((name,index)=><div className="category-item" key={name}><span className={`category-mark category-mark-${index%5}`}><Tag size={17}/></span><span><b>{name}</b><small>{products.filter(p=>p.category===name).length} produk terdaftar</small></span><button disabled={!canManage} onClick={async()=>{if(window.confirm(`Hapus kategori ${name}?`)){const {error}=await createClient().from('categories').delete().eq('name',name);if(error){tell('Kategori masih digunakan atau tidak dapat dihapus.');return}await onRefresh();tell('Kategori dihapus.')}}}>Hapus</button></div>)}</div></>:<><form className="category-add" onSubmit={async e=>{e.preventDefault();const value=draft.trim();if(!canManage){tell('Akses master data hanya untuk role Admin dan Super Admin.');return}if(!value)return;if(records.some(r=>r.toLowerCase()===value.toLowerCase())){tell(`${activeTab} tersebut sudah terdaftar.`);return}const next=[value,...records];if(!await saveMasterRecords(next))return;setDraft('');tell(`${activeTab} berhasil ditambahkan.`)}}><input aria-label={`Tambah ${activeTab}`} placeholder={activeTab==='Barcode'?'Masukkan kode barcode atau SKU':'Masukkan nama '+activeTab.toLowerCase()} disabled={!canManage} value={draft} onChange={e=>setDraft(e.target.value)}/><button type="submit" className="export-button" disabled={!canManage}><Plus size={15}/> Tambah {activeTab.toLowerCase()}</button></form><div className="category-list">{records.map((record,index)=><div className="category-item" key={`${record}-${index}`}><span className={`category-mark category-mark-${index%5}`}>{activeTab==='Barcode'?<Barcode size={17}/>:<Tag size={17}/>}</span><span><b>{record}</b><small>{activeTab==='Barcode'?'Kode katalog produk':activeTab==='Satuan'?`${products.filter(product=>product.unit.toLowerCase()===record.toLowerCase()).length} produk menggunakan satuan ini`:`Data ${activeTab.toLowerCase()} aktif`}</small></span><button disabled={!canManage} onClick={async()=>{if(activeTab==='Satuan'&&products.some(product=>product.unit.toLowerCase()===record.toLowerCase())){tell(`Satuan ${record} masih digunakan produk. Ubah satuan produk terlebih dahulu.`);return}if(activeTab==='Satuan'&&records.length<=1){tell('Minimal satu satuan harus tersedia.');return}if(window.confirm(`Hapus ${record}?`)){const next=records.filter(item=>item!==record);if(await saveMasterRecords(next))tell(`${activeTab} dihapus.`)}}}>Hapus</button></div>)}</div></>}</div><aside className="panel catalog-aside"><span className="aside-icon"><Boxes size={19}/></span><h2>Katalog yang rapi, kasir yang lebih cepat.</h2><p>Kategori produk akan muncul otomatis di filter terminal POS. Perubahan tersimpan langsung di database.</p><div><span>Produk terdaftar</span><b>{products.length}</b></div><div><span>Kategori aktif</span><b>{categories.length}</b></div><Link href="/inventory">Lihat semua produk <ArrowRight size={14}/></Link></aside></section></>
}
