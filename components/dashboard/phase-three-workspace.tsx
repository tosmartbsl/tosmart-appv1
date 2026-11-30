'use client'

import { useEffect, useMemo, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import Link from 'next/link'
import useSWR from 'swr'
import { Activity, ArrowDown, ArrowLeftRight, ArrowUp, Check, ChevronRight, CircleDollarSign, ClipboardList, Download, FileText, Package, Plus, Search, ShieldAlert, ShoppingCart, Truck, X } from 'lucide-react'
import { AppSidebar, Topbar } from './dashboard-shell'
import { getProductUnitOptions } from '@/lib/product-units'
import { calculateMovingAverageHpp, isValidInventoryQuantity, normalizeStockQuantity, toStockQuantity } from '@/lib/inventory-cost'
import { createClient } from '@/lib/supabase/client'
import { useAppUser } from '@/lib/auth/use-app-user'
import { featureForPath, hasFeatureAccess } from '@/lib/auth/permissions'
import { fetchCatalogData, fetchSales, fetchPurchases, fetchInventoryMovements, type CatalogProduct, type SaleRecord, type PurchaseRecord, type InventoryMovementRecord } from '@/lib/data/tosmart-data'
import PurchaseLinesEditor, { type PurchaseLineDraft } from './purchase-lines-editor'

type User = { id: string; name: string; email: string; role: string }
type Product = CatalogProduct
type Sale = SaleRecord
type Purchase = PurchaseRecord
type Movement = InventoryMovementRecord
const rupiah = (value: number) => `Rp ${Math.round(value).toLocaleString('id-ID')}`
const formatQuantity = (value: number) => value.toLocaleString('id-ID', { maximumFractionDigits: 3 })
const labelMap: Record<string, string> = { '/inventory': 'Inventori', '/sales': 'Penjualan', '/purchases': 'Pembelian' }
const links = [{ href: '/inventory', label: 'Produk & inventori', icon: Package }, { href: '/inventory/adjustments', label: 'Penyesuaian stok', icon: ArrowLeftRight }, { href: '/inventory/low-stock', label: 'Stok menipis', icon: ShieldAlert }, { href: '/sales', label: 'Riwayat penjualan', icon: CircleDollarSign }, { href: '/sales/returns', label: 'Retur penjualan', icon: ArrowDown }, { href: '/sales/invoices', label: 'Faktur', icon: FileText }, { href: '/purchases', label: 'Pesanan pembelian', icon: ShoppingCart }, { href: '/purchases/suppliers', label: 'Pemasok', icon: Truck }]

export default function PhaseThreeWorkspace() {
  const pathname = usePathname()
  const router = useRouter()
  const { user, isLoading: authLoading } = useAppUser()
  const [menuOpen, setMenuOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const { data: catalogData, isLoading: catalogLoading, mutate: refreshCatalog } = useSWR(user ? 'tosmart:catalog' : null, fetchCatalogData, { shouldRetryOnError: false })
  const { data: sales = [], mutate: refreshSales } = useSWR<Sale[]>(user ? 'tosmart:sales' : null, fetchSales, { shouldRetryOnError: false })
  const { data: purchases = [], mutate: refreshPurchases } = useSWR(user ? 'tosmart:purchases' : null, fetchPurchases, { shouldRetryOnError: false })
  const { data: movements = [], mutate: refreshMovements } = useSWR<Movement[]>(user ? 'tosmart:inventory-movements' : null, fetchInventoryMovements, { shouldRetryOnError: false })
  const products = (catalogData?.products || []) as Product[]
  const [purchaseLines, setPurchaseLines] = useState<PurchaseLineDraft[]>([])
  const [query, setQuery] = useState('')
  const [notice, setNotice] = useState('')
  const [dialog, setDialog] = useState<'adjust' | 'transfer' | 'purchase' | 'return' | 'receive' | null>(null)
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null)
  const [selectedPurchase, setSelectedPurchase] = useState<Purchase | null>(null)
  const [form, setForm] = useState({ productId: '', type: 'Tambah stok', quantity: '', reason: '', supplier: '', purchaseUnit: 'unit', conversionFactor: '1', purchasePrice: '', sellingPrice: '', warehouse: 'Gudang Utama', sourceWarehouse: 'Gudang Utama', destinationWarehouse: 'Gudang Belakang' })
  const section = pathname.startsWith('/sales') ? 'sales' : pathname.startsWith('/purchases') ? 'purchases' : 'inventory'
  const subpage = pathname.split('/')[2] || ''
  const title = section === 'inventory' ? 'Inventori' : section === 'sales' ? 'Penjualan' : 'Pembelian'

  const feature = featureForPath(pathname)
  const routeAllowed = Boolean(user && (!feature || hasFeatureAccess(user.role, feature)))
  useEffect(() => {
    if (!authLoading && !user) router.replace('/login')
    else if (user && feature && !routeAllowed) router.replace(hasFeatureAccess(user.role, 'dashboard') ? '/dashboard' : '/orders')
  }, [authLoading, user, feature, routeAllowed, router])
  const visibleProducts = useMemo(() => products.filter(product => `${product.name} ${product.sku}`.toLowerCase().includes(query.toLowerCase())), [products, query])
  const purchaseTotal = purchaseLines.reduce((sum, line) => sum + (Number(line.quantity) || 0) * (Number(line.purchasePrice) || 0), 0)
  const tell = (message: string) => { setNotice(message); window.setTimeout(() => setNotice(''), 3000) }
  const makePurchaseLine = (product: Product): PurchaseLineDraft => ({ productId: String(product.id), quantity: '', purchaseUnit: product.unit, conversionFactor: '1', purchasePrice: String(product.cost), sellingPrice: '' })
  const openDialog = (name: typeof dialog) => { const product = products[0]; const purchaseUnit = product?.unit || 'unit'; setForm({ productId: String(product?.id || ''), type: 'Tambah stok', quantity: '', reason: '', supplier: '', purchaseUnit, conversionFactor: '1', purchasePrice: product ? String(product.cost) : '', sellingPrice: '', warehouse: 'Gudang Utama', sourceWarehouse: 'Gudang Utama', destinationWarehouse: 'Gudang Belakang' }); setPurchaseLines(name === 'purchase' && product ? [makePurchaseLine(product)] : []); setDialog(name) }
  const updatePurchaseLine = (index: number, field: keyof PurchaseLineDraft, value: string) => {
    setPurchaseLines(current => current.map((line, lineIndex) => {
      if (lineIndex !== index) return line
      if (field === 'productId') {
        const product = products.find(item => item.id === Number(value))
        return product ? { ...makePurchaseLine(product), quantity: line.quantity } : { ...line, productId: value }
      }
      if (field === 'purchaseUnit') {
        const product = products.find(item => item.id === Number(line.productId))
        const unit = product && getProductUnitOptions(product).find(option => option.name === value)
        return unit ? { ...line, purchaseUnit: value, conversionFactor: String(unit.factor), purchasePrice: String(Math.round((product.cost || 0) * unit.factor)), sellingPrice: line.sellingPrice ? String(Math.round((Number(line.sellingPrice) / (Number(line.conversionFactor) || 1)) * unit.factor)) : '' } : line
      }
      return { ...line, [field]: value }
    }))
  }
  const addPurchaseLine = () => {
    const product = products.find(item => !purchaseLines.some(line => Number(line.productId) === item.id))
    if (!product) { tell('Semua produk sudah ditambahkan ke pesanan ini.'); return }
    setPurchaseLines(current => [...current, makePurchaseLine(product)])
  }
  const saveMovement = async (event: React.FormEvent) => {
    event.preventDefault()
    const product = products.find(item => item.id === Number(form.productId))
    const amount = Number(form.quantity)
    if (!product || !isValidInventoryQuantity(amount) || amount <= 0) { tell('Pilih produk dan masukkan jumlah positif dengan maksimal 3 angka desimal.'); return }
    const isTransfer = dialog === 'transfer'
    const delta = isTransfer ? 0 : form.type === 'Tambah stok' ? amount : form.type === 'Kurangi stok' ? -amount : amount - product.stock
    if (isTransfer && form.sourceWarehouse === form.destinationWarehouse) { tell('Gudang asal dan tujuan harus berbeda.'); return }
    if ((isTransfer && product.stock < amount) || product.stock + delta < 0) { tell('Stok tidak mencukupi untuk penyesuaian ini.'); return }
    try {
      const supabase = createClient()
      const result = isTransfer
        ? await supabase.rpc('transfer_inventory', { p_product_id: product.id, p_quantity: amount, p_source: form.sourceWarehouse, p_destination: form.destinationWarehouse })
        : await supabase.rpc('adjust_inventory', { p_product_id: product.id, p_delta: delta, p_kind: form.type, p_reason: form.reason.trim() || 'Penyesuaian stok', p_warehouse: form.warehouse })
      if (result.error) throw result.error
      await Promise.all([refreshCatalog(), refreshMovements()])
      setDialog(null)
      tell(isTransfer ? 'Transfer stok berhasil dicatat untuk kedua gudang.' : 'Penyesuaian stok tersimpan dan saldo inventori diperbarui.')
    } catch {
      tell('Perubahan stok tidak dapat disimpan. Periksa saldo dan akses inventori lalu coba kembali.')
    }
  }
  const createPurchase = async (event: React.FormEvent) => {
    event.preventDefault()
    const productIds = purchaseLines.map(line => Number(line.productId))
    const validLines = purchaseLines.map(line => {
      const product = products.find(item => item.id === Number(line.productId))
      const quantity = Number(line.quantity)
      const configuredUnit = product && getProductUnitOptions(product).find(option => option.name === line.purchaseUnit)
      const conversionFactor = configuredUnit?.factor ?? Number.NaN
      const purchasePrice = Number(line.purchasePrice)
      const sellingPrice = line.sellingPrice.trim() ? Number(line.sellingPrice) : undefined
      const valid = Boolean(product && configuredUnit && Number(line.conversionFactor) === conversionFactor && isValidInventoryQuantity(quantity) && isValidInventoryQuantity(conversionFactor) && Number.isFinite(purchasePrice) && purchasePrice > 0 && (sellingPrice === undefined || (Number.isFinite(sellingPrice) && sellingPrice > 0)))
      return { product, quantity, conversionFactor, purchasePrice, sellingPrice, purchaseUnit: line.purchaseUnit, valid }
    })
    if (!form.supplier.trim() || !validLines.length || validLines.some(line => !line.valid) || new Set(productIds).size !== productIds.length) { tell('Lengkapi vendor dan setiap item dengan satuan kemasan produk, jumlah, serta harga yang valid. Jumlah dan konversi maksimal 3 angka desimal.'); return }
    const items = validLines.map(({ product, quantity, conversionFactor, purchasePrice, sellingPrice, purchaseUnit }) => ({ product_id: product!.id, quantity, conversion_factor: conversionFactor, purchase_price: purchasePrice, purchase_unit: purchaseUnit, selling_price: sellingPrice ?? null, selling_price_unit: sellingPrice === undefined ? null : 'purchase' }))
    try {
      const { error } = await createClient().rpc('create_purchase', { p_supplier: form.supplier.trim(), p_note: form.reason.trim(), p_items: items })
      if (error) throw error
      await refreshPurchases()
      setDialog(null)
      tell('Pesanan pembelian dibuat. Stok dan HPP berubah setelah tiap item diterima.')
    } catch {
      tell('Pesanan pembelian tidak dapat dibuat. Periksa vendor, satuan, dan harga lalu coba kembali.')
    }
  }
  const approvePurchase = async (purchase: Purchase) => {
    const { error } = await createClient().rpc('approve_purchase', { p_purchase_id: purchase.id })
    if (error) { tell('Pesanan tidak dapat disetujui. Periksa status dan akses.'); return }
    await refreshPurchases()
    tell(`Pesanan ${purchase.id} disetujui. Stok bertambah setelah barang diterima.`)
  }
  const openReceive = (purchase: Purchase) => {
    const line = purchase.items.find(item => item.received < item.quantity - 0.000001) || purchase.items[0]
    const remaining = line ? line.quantity - line.received : 0
    setSelectedPurchase(purchase)
    setForm(current => ({ ...current, productId: String(line?.productId || ''), quantity: String(remaining), purchaseUnit: line?.purchaseUnit || products.find(product => product.id === line?.productId)?.unit || 'unit', conversionFactor: String(line?.conversionFactor || 1), purchasePrice: String(line?.price || 0), sellingPrice: line?.sellingPrice ? String(line.sellingPrice) : '' }))
    setDialog('receive')
  }
  const selectDialogProduct = (productId: string) => {
    if (dialog === 'receive') {
      const line = selectedPurchase?.items.find(item => item.productId === Number(productId))
      const product = products.find(item => item.id === Number(productId))
      setForm(current => ({ ...current, productId, quantity: String(Math.max(0, (line?.quantity || 0) - (line?.received || 0))), purchaseUnit: line?.purchaseUnit || product?.unit || 'unit', conversionFactor: String(line?.conversionFactor || 1), purchasePrice: String(line?.price || 0), sellingPrice: line?.sellingPrice ? String(line.sellingPrice) : '' }))
      return
    }
    const product = products.find(item => item.id === Number(productId))
    setForm(current => ({ ...current, productId, purchaseUnit: product?.unit || 'unit', conversionFactor: '1', purchasePrice: product ? String(product.cost) : '', sellingPrice: '' }))
  }
  const processReceive = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!selectedPurchase) return
    const line = selectedPurchase.items.find(item => item.productId === Number(form.productId))
    const quantity = Number(form.quantity)
    const remaining = line ? line.quantity - line.received : 0
    if (!line || !isValidInventoryQuantity(quantity) || quantity > remaining + 0.000001) { tell(`Jumlah penerimaan harus lebih dari 0 dan tidak melebihi sisa ${formatQuantity(remaining)} ${line?.purchaseUnit || 'satuan'}.`); return }
    try {
      const { error } = await createClient().rpc('receive_purchase_item', { p_purchase_id: selectedPurchase.id, p_product_id: line.productId, p_quantity: quantity, p_warehouse: form.warehouse })
      if (error) throw error
      await Promise.all([refreshCatalog(), refreshPurchases(), refreshMovements()])
      setDialog(null)
      setSelectedPurchase(null)
      tell('Penerimaan tersimpan. Stok, HPP rata-rata, dan status pesanan diperbarui.')
    } catch {
      tell('Barang tidak dapat diterima. Periksa sisa pesanan dan status persetujuan.')
    }
  }
  const returnSale = async (sale: Sale) => {
    if (!sale.items.length) { tell('Detail item transaksi tidak tersedia, jadi retur tidak dapat diproses.'); return }
    const { error } = await createClient().rpc('return_sale', { p_sale_id: sale.id })
    if (error) { tell('Retur tidak dapat diproses. Transaksi mungkin sudah diretur atau akses ditolak.'); return }
    await Promise.all([refreshCatalog(), refreshSales(), refreshMovements()])
    setDialog(null)
    setSelectedSale(null)
    tell('Retur diproses. Stok produk yang dikembalikan sudah bertambah.')
  }

  if (authLoading || catalogLoading || !user || !routeAllowed) return <div className="app-loading">Menyiapkan Tosmart…</div>
  const lowStock = products.filter(item => item.stock <= item.min)
  const inventoryValue = products.reduce((sum, item) => sum + item.cost * item.stock, 0)
  const isInventory = section === 'inventory'
  const isSales = section === 'sales'
  const isPurchases = section === 'purchases'
  const activeProduct = products.find(product => product.id === Number(form.productId))
  const activePurchaseLine = dialog === 'receive' ? selectedPurchase?.items.find(item => item.productId === Number(form.productId)) : undefined
  const previewQuantity = Number(form.quantity)
  const previewConversion = dialog === 'receive' ? Number(activePurchaseLine?.conversionFactor) || 1 : Number(form.conversionFactor)
  const previewPurchasePrice = dialog === 'receive' ? Number(activePurchaseLine?.price) || 0 : Number(form.purchasePrice)
  const previewStockQuantity = toStockQuantity(previewQuantity || 0, previewConversion || 0)
  const previewStockUnit = dialog === 'receive' ? activePurchaseLine?.stockUnit || activeProduct?.unit || 'unit' : activeProduct?.unit || 'unit'
  const projectedHpp = activeProduct && previewQuantity > 0 && previewPurchasePrice > 0 && previewConversion > 0
    ? calculateMovingAverageHpp({ currentStock: activeProduct.stock, currentHpp: activeProduct.cost, purchaseQuantity: previewQuantity, purchasePrice: previewPurchasePrice, unitsPerPurchase: previewConversion })
    : null
  const pageHeading = subpage === 'adjustments' ? 'Penyesuaian stok' : subpage === 'transfers' ? 'Transfer stok' : subpage === 'low-stock' ? 'Stok menipis' : subpage === 'returns' ? 'Retur penjualan' : subpage === 'invoices' ? 'Faktur penjualan' : subpage === 'suppliers' ? 'Pemasok' : isInventory ? 'Ringkasan stok' : isSales ? 'Riwayat penjualan' : 'Pesanan pembelian'

  return <div className={`dashboard-app${sidebarCollapsed ? ' sidebar-collapsed' : ''}`}><AppSidebar open={menuOpen} onClose={() => setMenuOpen(false)} user={user} collapsed={sidebarCollapsed} onToggle={() => setSidebarCollapsed(current => !current)}/><div className="app-main"><Topbar user={user} onMenu={() => setMenuOpen(true)}/><main className="dashboard-content phase-content"><div className="dashboard-heading phase-heading"><div><div className="breadcrumb"><Link href="/dashboard">OPERASIONAL TOKO</Link><ChevronRight size={13}/><span>{title.toUpperCase()}</span></div><h1>{pageHeading}</h1><p>{isInventory ? 'Pantau saldo, HPP per satuan stok, dan nilai persediaan toko.' : isSales ? 'Kelola transaksi, faktur, dan proses retur pelanggan.' : 'Buat PO dari produk terdaftar; stok dan HPP bergerak saat barang diterima.'}</p></div><button className="export-button" onClick={() => openDialog(isInventory ? subpage === 'transfers' ? 'transfer' : 'adjust' : isSales ? 'return' : 'purchase')}><Plus size={15}/>{isInventory ? subpage === 'transfers' ? 'Buat transfer' : 'Penyesuaian stok' : isSales ? 'Proses retur' : 'Buat pesanan'}</button></div>
    <div className="phase-three-subnav">{(isInventory ? links.slice(0,3) : isSales ? links.slice(3,6) : links.slice(6)).map(link=><Link key={link.href} href={link.href} className={pathname === link.href ? 'active' : ''}>{link.label}</Link>)}</div>
    {isInventory && <><section className="phase-three-kpis"><article><span>Nilai persediaan</span><b>{rupiah(inventoryValue)}</b><small>berdasarkan harga pokok</small></article><article><span>Jenis produk</span><b>{products.length}</b><small>produk aktif di katalog</small></article><article className={lowStock.length ? 'warning' : ''}><span>Perlu restock</span><b>{lowStock.length}</b><small>produk di bawah batas minimum</small></article><article><span>Pergerakan stok</span><b>{movements.length}</b><small>aktivitas tercatat</small></article></section>
      {subpage === 'low-stock' && <div className="phase-three-alert"><ShieldAlert size={18}/><span><b>Perhatian stok rendah</b><small>Prioritaskan pemesanan produk yang berada di atau di bawah stok minimum.</small></span></div>}
      <section className="panel phase-three-panel"><div className="phase-three-panel-head"><div><h2>{subpage === 'adjustments' ? 'Riwayat penyesuaian stok' : subpage === 'transfers' ? 'Riwayat pergerakan stok' : subpage === 'low-stock' ? 'Produk perlu restock' : 'Posisi persediaan'}</h2><p>{subpage === 'transfers' ? 'Penerimaan, transfer, dan mutasi antar gudang' : 'Saldo stok tersinkron dengan daftar produk dan penyesuaian manual'}</p></div><label className="phase-three-search"><Search size={15}/><input aria-label="Cari produk atau SKU" placeholder="Cari produk atau SKU…" value={query} onChange={event => setQuery(event.target.value)}/></label></div><div className="phase-three-table-wrap"><table className="phase-three-table"><thead>{subpage === 'adjustments' || subpage === 'transfers' ? <tr><th>Produk</th><th>Jenis</th><th>Jumlah</th><th>Alasan</th><th>Gudang</th><th>Tanggal</th></tr> : <tr><th>Produk</th><th>Kategori</th><th>Stok tersedia</th><th>Stok minimum</th><th>HPP / unit</th><th>Nilai stok</th><th>Status</th></tr>}</thead><tbody>{(subpage === 'adjustments' || subpage === 'transfers' ? movements.filter(row => `${row.product} ${row.sku}`.toLowerCase().includes(query.toLowerCase())).map(row => <tr key={row.id}><td><b>{row.product}</b><small>{row.sku}</small></td><td>{row.kind}</td><td className={row.quantity < 0 ? 'negative' : 'positive'}>{row.quantity > 0 ? '+' : ''}{formatQuantity(row.quantity)}</td><td>{row.reason}</td><td>{row.warehouse}</td><td>{new Date(row.date).toLocaleDateString('id-ID')}</td></tr>) : visibleProducts.filter(product => subpage !== 'low-stock' || product.stock <= product.min).map(product => <tr key={product.id}><td><b>{product.name}</b><small>{product.sku}</small>{getProductUnitOptions(product).length > 1 && <small>Kemasan beli: {getProductUnitOptions(product).slice(1).map(unit => `1 ${unit.name} = ${formatQuantity(unit.factor)} ${product.unit}`).join(' · ')}</small>}</td><td>{product.category}</td><td><b>{formatQuantity(product.stock)}</b><small>{product.unit}</small></td><td>{formatQuantity(product.min)} {product.unit}</td><td>{rupiah(product.cost)}<small>per {product.unit}</small></td><td>{rupiah(product.cost * product.stock)}</td><td><span className={`phase-status ${product.stock <= product.min ? 'status-warning' : 'status-good'}`}>{product.stock <= product.min ? 'Perlu restock' : 'Stok aman'}</span></td></tr>))}</tbody></table>{!visibleProducts.length && <div className="phase-three-empty">Tidak ada data yang cocok dengan pencarian.</div>}</div></section>
      <section className="panel phase-three-panel"><div className="phase-three-panel-head"><div><h2>Aktivitas stok terbaru</h2><p>Jejak perubahan persediaan yang tercatat</p></div><Activity size={18}/></div>{movements.length ? <div className="phase-three-movements">{movements.slice(0,5).map(row=><div key={row.id}><span className={row.quantity < 0 ? 'movement-down' : 'movement-up'}>{row.quantity < 0 ? <ArrowDown size={15}/> : <ArrowUp size={15}/>}</span><span><b>{row.kind} · {row.product}</b><small>{row.reason} · {row.warehouse}</small></span><strong className={row.quantity < 0 ? 'negative' : 'positive'}>{row.quantity > 0 ? '+' : ''}{row.quantity}</strong><time>{new Date(row.date).toLocaleDateString('id-ID')}</time></div>)}</div> : <div className="phase-three-empty">Belum ada pergerakan stok. Penyesuaian yang dicatat akan tampil di sini.</div>}</section></>}
    {isSales && <section className="panel phase-three-panel"><div className="phase-three-panel-head"><div><h2>{subpage === 'returns' ? 'Transaksi untuk retur' : subpage === 'invoices' ? 'Daftar faktur' : 'Semua transaksi'}</h2><p>Data berasal dari transaksi kasir Tosmart</p></div><label className="phase-three-search"><Search size={15}/><input aria-label="Cari transaksi" placeholder="Cari nomor transaksi…" value={query} onChange={event => setQuery(event.target.value)}/></label></div><div className="phase-three-table-wrap"><table className="phase-three-table"><thead><tr><th>Nomor transaksi</th><th>Tanggal</th><th>Pelanggan / kasir</th><th>Metode</th><th>Total</th><th>Status</th><th>Aksi</th></tr></thead><tbody>{sales.filter(sale => sale.invoice.toLowerCase().includes(query.toLowerCase())).map(sale=><tr key={sale.invoice}><td><b>{sale.invoice}</b><small>{sale.items?.length || 0} item</small></td><td>{new Date(sale.date).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}</td><td>{sale.customer || 'Pelanggan umum'}<small>{sale.cashier || 'Kasir Tosmart'}</small></td><td>{sale.payment}</td><td><b>{rupiah(sale.total)}</b></td><td><span className={`phase-status ${sale.status === 'Diretur' ? 'status-neutral' : 'status-good'}`}>{sale.status || 'Selesai'}</span></td><td><button className="phase-action" disabled={sale.status === 'Diretur'} onClick={() => { setSelectedSale(sale); setDialog('return') }}>Proses retur</button></td></tr>)}</tbody></table>{!sales.length && <div className="phase-three-empty"><ClipboardList size={25}/><b>Belum ada transaksi</b><span>Transaksi yang diselesaikan melalui POS akan otomatis muncul di sini.</span><Link href="/pos">Buka kasir POS</Link></div>}</div></section>}
    {isPurchases && <section className="panel phase-three-panel"><div className="phase-three-panel-head"><div><h2>{subpage === 'suppliers' ? 'Daftar pemasok' : 'Pesanan pembelian'}</h2><p>Lacak status pesanan dan penerimaan stok pemasok</p></div><label className="phase-three-search"><Search size={15}/><input aria-label="Cari pesanan" placeholder="Cari nomor PO atau pemasok…" value={query} onChange={event => setQuery(event.target.value)}/></label></div>{subpage === 'suppliers' ? <div className="phase-three-supplier-list">{[...new Set([...purchases.map(purchase => purchase.supplier), 'PT Pangan Sejahtera','CV Segar Makmur','UD Sumber Rezeki'])].map(supplier=><article key={supplier}><span className="supplier-mark"><Truck size={18}/></span><div><b>{supplier}</b><small>{purchases.filter(purchase => purchase.supplier === supplier).length ? `${purchases.filter(purchase => purchase.supplier === supplier).length} pesanan tercatat` : 'Vendor terdaftar'}</small></div><span className="phase-status status-good">Aktif</span></article>)}</div> : <div className="phase-three-table-wrap"><table className="phase-three-table"><thead><tr><th>Nomor PO</th><th>Pemasok</th><th>Tanggal</th><th>Jumlah</th><th>Total</th><th>Status</th><th>Aksi</th></tr></thead><tbody>{purchases.filter(item => `${item.id} ${item.supplier}`.toLowerCase().includes(query.toLowerCase())).map(purchase=><tr key={purchase.id}><td><b>{purchase.id}</b>{purchase.note && <small>{purchase.note}</small>}</td><td>{purchase.supplier}</td><td>{new Date(purchase.date).toLocaleDateString('id-ID')}</td><td>{purchase.items.map(item => { const product = products.find(row => row.id === item.productId); const factor = Number(item.conversionFactor) || 1; const purchaseUnit = item.purchaseUnit || product?.unit || 'unit'; const stockUnit = item.stockUnit || product?.unit || purchaseUnit; return <span key={item.productId}><b>{formatQuantity(item.quantity)} {purchaseUnit} · {item.name}</b><small>{formatQuantity(item.received)} {purchaseUnit} diterima = {formatQuantity(toStockQuantity(item.received, factor))} {stockUnit}</small><small>{rupiah(item.price)} / {purchaseUnit} · HPP masuk {rupiah(item.price / factor)} / {stockUnit}</small></span>})}</td><td><b>{rupiah(purchase.total)}</b></td><td><span className={`phase-status ${purchase.status === 'Received' ? 'status-good' : 'status-warning'}`}>{purchase.status}</span></td><td><button className="phase-action" disabled={purchase.status === 'Received' || purchase.status === 'Cancelled'} onClick={() => purchase.status === 'Pending' ? approvePurchase(purchase) : openReceive(purchase)}>{purchase.status === 'Received' ? 'Selesai' : purchase.status === 'Pending' ? 'Setujui' : 'Terima stok'}</button></td></tr>)}</tbody></table>{!purchases.length && <div className="phase-three-empty"><ShoppingCart size={25}/><b>Belum ada pesanan pembelian</b><span>Buat pesanan untuk memasukkan stok dari pemasok.</span><button onClick={() => openDialog('purchase')}>Buat pesanan</button></div>}</div>}</section>}
    {notice && <div className="phase-toast" role="status"><Check size={16}/>{notice}</div>}
    {dialog && <div className="phase-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) { setDialog(null); setSelectedSale(null) } }}><section className={`phase-modal phase-three-dialog${dialog === 'purchase' ? ' purchase-dialog' : ''}`} aria-labelledby="phase-three-dialog-title"><div className="phase-modal-head"><div><h2 id="phase-three-dialog-title">{dialog === 'adjust' ? 'Penyesuaian stok' : dialog === 'transfer' ? 'Transfer stok' : dialog === 'purchase' ? 'Pesanan pembelian baru' : dialog === 'receive' ? 'Penerimaan barang' : 'Konfirmasi retur'}</h2><p>{dialog === 'return' ? `Kembalikan item transaksi ${selectedSale?.invoice || ''} ke persediaan.` : 'Lengkapi detail untuk mencatat perubahan operasional.'}</p></div><button aria-label="Tutup dialog" onClick={() => { setDialog(null); setSelectedSale(null) }}><X size={18}/></button></div>{dialog === 'return' ? <><div className="phase-return-summary"><span>Nomor transaksi</span><b>{selectedSale?.invoice}</b><span>Nilai transaksi</span><b>{rupiah(selectedSale?.total || 0)}</b><span>Item yang akan dikembalikan</span><b>{selectedSale?.items?.map(item => `${item.name} × ${item.quantity}`).join(', ') || 'Detail item tidak tersedia'}</b></div><div className="phase-modal-actions"><button onClick={() => { setDialog(null); setSelectedSale(null) }}>Batal</button><button className="export-button" onClick={() => selectedSale && returnSale(selectedSale)}>Konfirmasi retur</button></div></> : <form onSubmit={dialog === 'purchase' ? createPurchase : dialog === 'receive' ? processReceive : saveMovement}><div className="phase-three-form-grid">{dialog !== 'purchase' && <label>Produk<select disabled={dialog === 'receive' && (selectedPurchase?.items.length ?? 0) <= 1} value={form.productId} onChange={event => selectDialogProduct(event.target.value)}>{dialog === 'receive' ? selectedPurchase?.items.map(item => <option key={item.productId} value={item.productId} disabled={item.received >= item.quantity - 0.000001}>{item.name} · sisa {formatQuantity(item.quantity - item.received)} {item.purchaseUnit || item.stockUnit || 'unit'}</option>) : products.map(product => <option key={product.id} value={product.id}>{product.name} · stok {formatQuantity(product.stock)} {product.unit}</option>)}</select></label>}{dialog === 'adjust' && <label>Jenis penyesuaian<select value={form.type} onChange={event => setForm({...form,type:event.target.value})}><option>Tambah stok</option><option>Kurangi stok</option><option>Atur jumlah pasti</option></select></label>}{dialog === 'purchase' && <><label className="full-field">Nama vendor<input required maxLength={120} placeholder="Contoh: PT Pangan Sejahtera" value={form.supplier} onChange={event => setForm({...form,supplier:event.target.value})}/></label><PurchaseLinesEditor products={products} lines={purchaseLines} onChangeLine={updatePurchaseLine} onAddLine={addPurchaseLine} onRemoveLine={index => setPurchaseLines(current => current.filter((_, lineIndex) => lineIndex !== index))}/></>}{dialog !== 'purchase' && <label>{dialog === 'transfer' ? 'Jumlah dipindahkan' : dialog === 'receive' ? 'Jumlah diterima' : form.type === 'Atur jumlah pasti' ? 'Jumlah stok baru' : 'Jumlah unit'}<input type="number" min={dialog === 'receive' ? '0.001' : '1'} max={dialog === 'receive' ? Math.max(0.001, (selectedPurchase?.items.find(item => item.productId === Number(form.productId))?.quantity ?? 1) - (selectedPurchase?.items.find(item => item.productId === Number(form.productId))?.received ?? 0)) : undefined} step={dialog === 'receive' ? '0.001' : '1'} required value={form.quantity} onChange={event => setForm({...form,quantity:event.target.value})}/></label>}{dialog === 'transfer' && <><label>Gudang asal<select value={form.sourceWarehouse} onChange={event => setForm({...form,sourceWarehouse:event.target.value})}><option>Gudang Utama</option><option>Gudang Belakang</option></select></label><label>Gudang tujuan<select value={form.destinationWarehouse} onChange={event => setForm({...form,destinationWarehouse:event.target.value})}><option>Gudang Belakang</option><option>Gudang Utama</option></select></label></>}{dialog !== 'purchase' && <label>Gudang<select value={form.warehouse} onChange={event => setForm({...form,warehouse:event.target.value})}><option>Gudang Utama</option><option>Gudang Belakang</option></select></label>}<label className="full-field">{dialog === 'purchase' ? 'Catatan pesanan' : 'Alasan / catatan'}<input value={form.reason} onChange={event => setForm({...form,reason:event.target.value})} placeholder="Contoh: stok opname, barang rusak…"/></label></div>{dialog === 'purchase' && <div className="purchase-preview" aria-live="polite"><span><b>Ringkasan pesanan</b><small>{purchaseLines.length} produk unik · total dihitung dari seluruh baris pesanan.</small><small>Stok dan HPP produk hanya berubah saat setiap barang diterima.</small></span><strong>Total pesanan {rupiah(Math.round(purchaseTotal))}</strong></div>}{dialog === 'receive' && <div className="purchase-preview" aria-live="polite"><span><b>Ringkasan penerimaan</b><small>{formatQuantity(previewQuantity || 0)} {activePurchaseLine?.purchaseUnit || form.purchaseUnit} × {formatQuantity(previewConversion || 0)} = {formatQuantity(previewStockQuantity)} {previewStockUnit}</small><small>Harga masuk {previewConversion > 0 ? rupiah(previewPurchasePrice / previewConversion) : '—'} / {previewStockUnit} · HPP saat ini {rupiah(activeProduct?.cost || 0)} / {previewStockUnit}</small><small>{projectedHpp === null ? 'Isi jumlah, konversi, dan harga untuk melihat HPP setelah diterima.' : `Estimasi HPP rata-rata setelah diterima: ${rupiah(projectedHpp)} / ${previewStockUnit}`}</small></span><strong>Nilai diterima {rupiah(Math.round((previewQuantity || 0) * (previewPurchasePrice || 0)))}</strong></div>}<div className="phase-modal-actions"><button type="button" onClick={() => setDialog(null)}>Batal</button><button type="submit" className="export-button"><Check size={15}/>{dialog === 'purchase' ? 'Simpan pesanan' : dialog === 'transfer' ? 'Konfirmasi transfer' : dialog === 'receive' ? 'Catat penerimaan' : 'Simpan penyesuaian'}</button></div></form>}</section></div>}
    </main></div></div>
}
