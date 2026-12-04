'use client'

import { useMemo, useRef, useState } from 'react'
import useSWR, { useSWRConfig } from 'swr'
import { usePathname } from 'next/navigation'
import Link from 'next/link'
import { Activity, ArrowDown, ArrowLeftRight, ArrowUp, Check, ChevronRight, CircleDollarSign, ClipboardList, Download, FileText, Package, Plus, Search, ShieldAlert, ShoppingCart, Trash2, Truck, X } from 'lucide-react'
import { AppSidebar, Topbar } from './dashboard-shell'
import { getProductUnitOptions } from '@/lib/product-units'
import { calculateMovingAverageHpp, isValidInventoryQuantity, toStockQuantity } from '@/lib/inventory-cost'
import PurchaseLinesEditor, { type PurchaseLineDraft } from './purchase-lines-editor'
import { useAuthSession } from '@/components/auth/session-provider'
import { PERMISSIONS } from '@/lib/auth/permission-codes'
import { getRoleHomePath, roleCanAccessRoute, roleHasPermission } from '@/lib/auth/role-permissions'
type Product = { id: string; name: string; sku: string; category: string; price: number; cost: number; stock: number; min: number; status: boolean; unit: string; purchaseUnits?: { name: string; factor: number }[] }
type SaleItem = { id: string; name: string; sku: string; quantity: number; price: number; category?: string }
type Sale = { invoice: string; date: string; total: number; payment: string; status?: string; customer?: string; cashier?: string; items?: SaleItem[] }
type Purchase = { id: string; purchaseId: string; supplier: string; date: string; total: number; note?: string; status: 'Draft' | 'Pending' | 'Approved' | 'Ordered' | 'Partially Received' | 'Received' | 'Cancelled'; items: { id: string; productId: string; name: string; sku: string; quantity: number; received: number; price: number; purchaseUnit?: string; stockUnit?: string; conversionFactor?: number; sellingPrice?: number; sellingPriceUnit?: 'purchase' | 'stock' }[] }
type Movement = { id: string; date: string; product: string; sku: string; kind: string; quantity: number; reason: string; warehouse: string }
const rupiah = (value: number) => `Rp ${Math.round(value).toLocaleString('id-ID')}`
const formatQuantity = (value: number) => value.toLocaleString('id-ID', { maximumFractionDigits: 3 })
type CatalogResponse = { products: Product[]; categories: string[]; units: string[] }
type PurchaseResponse = { purchases: Purchase[]; suppliers: { id: string; name: string; phone: string | null }[] }
type SalesResponse = { sales: Sale[] }
type MovementsResponse = { movements: Movement[] }
async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { cache: 'no-store' })
  const payload = await response.json()
  if (!response.ok || !payload.ok) throw new Error(payload.error?.message || 'Data gagal dimuat.')
  return payload.data as T
}
async function sendJson<T>(url: string, method: 'POST' | 'PATCH' | 'DELETE', body: unknown, idempotencyKey?: string): Promise<T> {
  const response = await fetch(url, { method, headers: { 'Content-Type': 'application/json', ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}) }, body: JSON.stringify(body) })
  const payload = await response.json()
  if (!response.ok || !payload.ok) { const message = payload.error?.message || 'Perubahan gagal disimpan.'; const reference = payload.error?.requestId ? ` (ID laporan: ${payload.error.requestId})` : ''; throw new Error(`${message}${reference}`) }
  return payload.data as T
}
const labelMap: Record<string, string> = { '/inventory': 'Inventori', '/sales': 'Penjualan', '/purchases': 'Pembelian' }
const links = [{ href: '/inventory', label: 'Produk & inventori', icon: Package }, { href: '/inventory/adjustments', label: 'Penyesuaian stok', icon: ArrowLeftRight }, { href: '/inventory/transfers', label: 'Transfer stok', icon: Truck }, { href: '/inventory/low-stock', label: 'Stok menipis', icon: ShieldAlert }, { href: '/sales/returns', label: 'Retur penjualan', icon: ArrowDown }, { href: '/sales/invoices', label: 'Faktur', icon: FileText }, { href: '/purchases', label: 'Pesanan pembelian', icon: ShoppingCart }, { href: '/purchases/suppliers', label: 'Pemasok', icon: Truck }]

export default function PhaseThreeWorkspace() {
  const pathname = usePathname()
  const { user } = useAuthSession()
  const { mutate: mutateCache } = useSWRConfig()
  const [menuOpen, setMenuOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [purchaseLines, setPurchaseLines] = useState<PurchaseLineDraft[]>([])
  const [query, setQuery] = useState('')
  const [notice, setNotice] = useState('')
  const [dialog, setDialog] = useState<'adjust' | 'transfer' | 'purchase' | 'return' | 'receive' | null>(null)
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null)
  const [selectedPurchase, setSelectedPurchase] = useState<Purchase | null>(null)
  const receiveIdempotencyKey = useRef<string | null>(null)
  const [form, setForm] = useState({ productId: '', type: 'Tambah stok', quantity: '', reason: '', supplier: '', purchaseUnit: 'unit', conversionFactor: '1', purchasePrice: '', sellingPrice: '', warehouse: 'Gudang Utama', sourceWarehouse: 'Gudang Utama', destinationWarehouse: 'Gudang Belakang' })
  const section = pathname.startsWith('/sales') ? 'sales' : pathname.startsWith('/purchases') ? 'purchases' : 'inventory'
  const subpage = pathname.split('/')[2] || ''
  const title = section === 'inventory' ? 'Inventori' : section === 'sales' ? 'Penjualan' : 'Pembelian'
  const canAdjustInventory = roleHasPermission(user.role, PERMISSIONS.inventoryAdjust)
  const canCreateTransfer = roleHasPermission(user.role, PERMISSIONS.transfersCreate)
  const canManagePurchasing = roleHasPermission(user.role, PERMISSIONS.purchasingCreate)
  const canApprovePurchases = roleHasPermission(user.role, PERMISSIONS.purchasingApprove)
  const canReceivePurchases = roleHasPermission(user.role, PERMISSIONS.purchasingReceive)
  const canCancelPurchases = roleHasPermission(user.role, PERMISSIONS.purchasingCancel)
  const canReturnSales = roleCanAccessRoute(user.role, '/sales')
  const canViewProducts = roleHasPermission(user.role, PERMISSIONS.productsView)
  const { data: catalogData, error: catalogError, mutate: mutateCatalog } = useSWR<CatalogResponse, Error>(user && canViewProducts ? '/api/catalog?mode=products' : null, fetchJson)
  const { data: salesData, error: salesError, mutate: mutateSales } = useSWR<SalesResponse, Error>(user && section === 'sales' && roleHasPermission(user.role, PERMISSIONS.posView) ? '/api/pos' : null, fetchJson)
  const { data: purchaseData, error: purchaseError, mutate: mutatePurchases } = useSWR<PurchaseResponse, Error>(user && section === 'purchases' ? '/api/purchases' : null, fetchJson)
  const { data: movementData, mutate: mutateMovements } = useSWR<MovementsResponse, Error>(user && section === 'inventory' ? '/api/inventory/adjustments' : null, fetchJson)
  const products = catalogData?.products ?? []
  const sales = salesData?.sales ?? []
  const purchases = purchaseData?.purchases ?? []
  const movements = movementData?.movements ?? []
  const visibleProducts = useMemo(() => products.filter(product => `${product.name} ${product.sku}`.toLowerCase().includes(query.toLowerCase())), [products, query])
  const purchaseTotal = purchaseLines.reduce((sum, line) => sum + (Number(line.quantity) || 0) * (Number(line.purchasePrice) || 0), 0)
  const tell = (message: string) => { setNotice(message); window.setTimeout(() => setNotice(''), 3000) }
  const makePurchaseLine = (product: Product): PurchaseLineDraft => ({ productId: String(product.id), quantity: '', purchaseUnit: product.unit, conversionFactor: '1', purchasePrice: String(product.cost), sellingPrice: '' })
  const openDialog = (name: typeof dialog) => { const product = products[0]; const purchaseUnit = product?.unit || 'unit'; setForm({ productId: String(product?.id || ''), type: 'Tambah stok', quantity: '', reason: '', supplier: '', purchaseUnit, conversionFactor: '1', purchasePrice: product ? String(product.cost) : '', sellingPrice: '', warehouse: 'Gudang Utama', sourceWarehouse: 'Gudang Utama', destinationWarehouse: 'Gudang Belakang' }); setPurchaseLines(name === 'purchase' && product ? [makePurchaseLine(product)] : []); setDialog(name) }
  const updatePurchaseLine = (index: number, field: keyof PurchaseLineDraft, value: string) => {
    setPurchaseLines(current => current.map((line, lineIndex) => {
      if (lineIndex !== index) return line
      if (field === 'productId') {
        const product = products.find(item => item.id === value)
        return product ? { ...makePurchaseLine(product), quantity: line.quantity } : { ...line, productId: value }
      }
      if (field === 'purchaseUnit') {
        const product = products.find(item => item.id === line.productId)
        const unit = product && getProductUnitOptions(product).find(option => option.name === value)
        return unit ? { ...line, purchaseUnit: value, conversionFactor: String(unit.factor), purchasePrice: String(Math.round((product.cost || 0) * unit.factor)), sellingPrice: line.sellingPrice ? String(Math.round((Number(line.sellingPrice) / (Number(line.conversionFactor) || 1)) * unit.factor)) : '' } : line
      }
      return { ...line, [field]: value }
    }))
  }
  const addPurchaseLine = () => {
    const product = products.find(item => !purchaseLines.some(line => line.productId === item.id))
    if (!product) { tell('Semua produk sudah ditambahkan ke pesanan ini.'); return }
    setPurchaseLines(current => [...current, makePurchaseLine(product)])
  }
  const saveMovement = async (event: React.FormEvent) => {
    event.preventDefault()
    if (dialog !== 'adjust' || !canAdjustInventory) {
      tell('Alur transfer antar gudang belum tersedia pada versi ini; tidak ada stok yang diubah.')
      return
    }
    const product = products.find(item => item.id === form.productId)
    const amount = Number(form.quantity)
    if (!product || !isValidInventoryQuantity(amount)) { tell('Pilih produk dan masukkan jumlah stok yang valid hingga tiga angka desimal.'); return }
    try {
      await sendJson('/api/inventory/adjustments', 'POST', { productId: product.id, type: form.type, quantity: amount, reason: form.reason.trim() })
      await Promise.all([mutateCatalog(), mutateMovements()])
      setDialog(null)
      tell('Penyesuaian stok tersimpan dan saldo inventori diperbarui dari database.')
    } catch (error) {
      tell(error instanceof Error ? error.message : 'Penyesuaian stok gagal disimpan.')
    }
  }
  const createPurchase = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!canManagePurchasing) return
    const productIds = purchaseLines.map(line => line.productId)
    const validLines = purchaseLines.map(line => {
      const product = products.find(item => item.id === line.productId)
      const quantity = Number(line.quantity)
      const configuredUnit = product && getProductUnitOptions(product).find(option => option.name === line.purchaseUnit)
      const conversionFactor = configuredUnit?.factor ?? Number.NaN
      const purchasePrice = Number(line.purchasePrice)
      const sellingPrice = line.sellingPrice.trim() ? Number(line.sellingPrice) : undefined
      const valid = Boolean(product && configuredUnit && Number(line.conversionFactor) === conversionFactor && isValidInventoryQuantity(quantity) && isValidInventoryQuantity(conversionFactor) && Number.isFinite(purchasePrice) && purchasePrice > 0 && (sellingPrice === undefined || (Number.isFinite(sellingPrice) && sellingPrice > 0)))
      return { product, quantity, purchasePrice, sellingPrice, purchaseUnit: line.purchaseUnit, valid }
    })
    if (!form.supplier.trim() || !validLines.length || validLines.some(line => !line.valid) || new Set(productIds).size !== productIds.length) { tell('Lengkapi vendor dan setiap item dengan satuan kemasan produk, jumlah, serta harga yang valid. Jumlah dan konversi maksimal 3 angka desimal.'); return }
    try {
      await sendJson('/api/purchases', 'POST', {
        supplier: form.supplier.trim(),
        note: form.reason.trim() || undefined,
        items: validLines.map(line => ({ productId: line.product!.id, quantity: line.quantity, purchaseUnit: line.purchaseUnit, purchasePrice: line.purchasePrice, sellingPrice: line.sellingPrice })),
      })
      await mutatePurchases()
      setDialog(null)
      tell('Pesanan pembelian tersimpan. Stok baru bertambah saat barang diterima.')
    } catch (error) {
      tell(error instanceof Error ? error.message : 'Pesanan pembelian gagal disimpan.')
    }
  }
  const approvePurchase = async (purchase: Purchase) => {
    if (!canApprovePurchases) return
    try {
      await sendJson('/api/purchases', 'PATCH', { action: 'approve', purchaseId: purchase.purchaseId })
      await mutatePurchases()
      tell(`Pesanan ${purchase.id} disetujui. Stok bertambah setelah barang diterima.`)
    } catch (error) {
      tell(error instanceof Error ? error.message : 'Persetujuan pesanan gagal disimpan.')
    }
  }
  const cancelPurchase = async (purchase: Purchase) => {
    const hasReceivedItems = purchase.items.some(item => item.received > 0)
    const confirmation = hasReceivedItems
      ? `Hapus permanen PO ${purchase.id} beserta detail dan penerimaannya? Penghapusan hanya berhasil jika seluruh stok penerimaan masih tersedia dan HPP dapat dikoreksi dengan aman.`
      : `Hapus permanen PO ${purchase.id} beserta seluruh detailnya?`
    if (!canCancelPurchases || !window.confirm(confirmation)) return
    try {
      await sendJson('/api/purchases', 'DELETE', { purchaseId: purchase.purchaseId, reason: 'Penghapusan permanen oleh Super Admin' })
      await Promise.all([
        mutatePurchases(),
        mutateCache((key) => typeof key === 'string' && (key.startsWith('/api/purchases') || key.startsWith('/api/catalog') || key.startsWith('/api/inventory')), undefined, { revalidate: true }),
      ])
      tell(`PO ${purchase.id}, detail, dan data penerimaan terkait berhasil dihapus permanen.`)
    } catch (error) {
      tell(error instanceof Error ? error.message : 'PO pembelian gagal dihapus.')
    }
  }
  const openReceive = (purchase: Purchase) => {
    if (!canReceivePurchases) return
    const line = purchase.items.find(item => item.received < item.quantity - 0.000001) || purchase.items[0]
    const remaining = line ? line.quantity - line.received : 0
    setSelectedPurchase(purchase)
    receiveIdempotencyKey.current = crypto.randomUUID()
    setForm(current => ({ ...current, productId: line?.productId || '', quantity: String(remaining), purchaseUnit: line?.purchaseUnit || products.find(product => product.id === line?.productId)?.unit || 'unit', conversionFactor: String(line?.conversionFactor || 1), purchasePrice: String(line?.price || 0), sellingPrice: line?.sellingPrice ? String(line.sellingPrice) : '' }))
    setDialog('receive')
  }
  const selectDialogProduct = (productId: string) => {
    if (dialog === 'receive') {
      const line = selectedPurchase?.items.find(item => item.productId === productId)
      const product = products.find(item => item.id === productId)
      setForm(current => ({ ...current, productId, quantity: String(Math.max(0, (line?.quantity || 0) - (line?.received || 0))), purchaseUnit: line?.purchaseUnit || product?.unit || 'unit', conversionFactor: String(line?.conversionFactor || 1), purchasePrice: String(line?.price || 0), sellingPrice: line?.sellingPrice ? String(line.sellingPrice) : '' }))
      return
    }
    const product = products.find(item => item.id === productId)
    setForm(current => ({ ...current, productId, purchaseUnit: product?.unit || 'unit', conversionFactor: '1', purchasePrice: product ? String(product.cost) : '', sellingPrice: '' }))
  }
  const processReceive = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!canReceivePurchases || !selectedPurchase) return
    const line = selectedPurchase.items.find(item => item.productId === form.productId)
    const quantity = Number(form.quantity)
    const remaining = line ? line.quantity - line.received : 0
    if (!line || !isValidInventoryQuantity(quantity) || quantity > remaining + 0.000001) { tell(`Jumlah penerimaan harus lebih dari 0 dan tidak melebihi sisa ${formatQuantity(remaining)} ${line?.purchaseUnit || 'satuan'}.`); return }
    try {
      await sendJson('/api/purchases', 'PATCH', { action: 'receive', purchaseId: selectedPurchase.purchaseId, items: [{ itemId: line.id, quantity }] }, receiveIdempotencyKey.current ?? undefined)
      await Promise.all([mutatePurchases(), mutateCatalog()])
      const stockQuantity = toStockQuantity(quantity, Number(line.conversionFactor) || 1)
      const stockUnit = line.stockUnit || products.find(product => product.id === line.productId)?.unit || 'unit'
      setDialog(null)
      setSelectedPurchase(null)
      receiveIdempotencyKey.current = null
      tell(`${formatQuantity(stockQuantity)} ${stockUnit} diterima. Saldo stok dan HPP diperbarui dari database.`)
    } catch (error) {
      tell(error instanceof Error ? error.message : 'Penerimaan barang gagal disimpan.')
    }
  }
  const returnSale = (sale: Sale) => {
    if (!canReturnSales) return
    tell(`Retur ${sale.invoice} belum disimpan ke database; stok tidak diubah.`)
  }

  if (!user) return <div className="app-loading">Menyiapkan Tosmart…</div>
  if ((canViewProducts && !catalogData && !catalogError) || (section === 'purchases' && !purchaseData && !purchaseError) || (section === 'sales' && roleHasPermission(user.role, PERMISSIONS.posView) && !salesData && !salesError)) return <div className="app-loading">Memuat data operasional…</div>
  if (catalogError || purchaseError || salesError) return <div className="app-loading" role="alert"><p>{catalogError?.message || purchaseError?.message || salesError?.message || 'Gagal memuat data.'}</p><button type="button" onClick={() => { void mutateCatalog(); void mutatePurchases(); void mutateSales() }}>Coba lagi</button></div>
  const lowStock = products.filter(item => item.stock <= item.min)
  const inventoryValue = products.reduce((sum, item) => sum + item.cost * item.stock, 0)
  const isInventory = section === 'inventory'
  const isSales = section === 'sales'
  const isPurchases = section === 'purchases'
  const activeProduct = products.find(product => product.id === form.productId)
  const activePurchaseLine = dialog === 'receive' ? selectedPurchase?.items.find(item => item.productId === form.productId) : undefined
  const previewQuantity = Number(form.quantity)
  const previewConversion = dialog === 'receive' ? Number(activePurchaseLine?.conversionFactor) || 1 : Number(form.conversionFactor)
  const previewPurchasePrice = dialog === 'receive' ? Number(activePurchaseLine?.price) || 0 : Number(form.purchasePrice)
  const previewStockQuantity = toStockQuantity(previewQuantity || 0, previewConversion || 0)
  const previewStockUnit = dialog === 'receive' ? activePurchaseLine?.stockUnit || activeProduct?.unit || 'unit' : activeProduct?.unit || 'unit'
  const projectedHpp = activeProduct && previewQuantity > 0 && previewPurchasePrice > 0 && previewConversion > 0
    ? calculateMovingAverageHpp({ currentStock: activeProduct.stock, currentHpp: activeProduct.cost, purchaseQuantity: previewQuantity, purchasePrice: previewPurchasePrice, unitsPerPurchase: previewConversion })
    : null
  const pageHeading = subpage === 'adjustments' ? 'Penyesuaian stok' : subpage === 'transfers' ? 'Transfer stok' : subpage === 'low-stock' ? 'Stok menipis' : subpage === 'returns' ? 'Retur penjualan' : subpage === 'invoices' ? 'Faktur penjualan' : subpage === 'suppliers' ? 'Pemasok' : isInventory ? 'Ringkasan stok' : isSales ? 'Riwayat penjualan' : 'Pesanan pembelian'

  return <div className={`dashboard-app${sidebarCollapsed ? ' sidebar-collapsed' : ''}`}><AppSidebar open={menuOpen} onClose={() => setMenuOpen(false)} user={user} collapsed={sidebarCollapsed} onToggle={() => setSidebarCollapsed(current => !current)}/><div className="app-main"><Topbar user={user} onMenu={() => setMenuOpen(true)}/><main className="dashboard-content phase-content"><div className="dashboard-heading phase-heading"><div><div className="breadcrumb"><Link href={getRoleHomePath(user.role)}>OPERASIONAL TOKO</Link><ChevronRight size={13}/><span>{title.toUpperCase()}</span></div><h1>{pageHeading}</h1><p>{isInventory ? 'Pantau saldo, HPP per satuan stok, dan nilai persediaan toko.' : isSales ? 'Kelola transaksi, faktur, dan proses retur pelanggan.' : 'Buat PO dari produk terdaftar; stok dan HPP bergerak saat barang diterima.'}</p></div>{(isInventory ? subpage === 'transfers' ? canCreateTransfer : canAdjustInventory : isSales ? canReturnSales : canManagePurchasing) && <button className="export-button" onClick={() => openDialog(isInventory ? subpage === 'transfers' ? 'transfer' : 'adjust' : isSales ? 'return' : 'purchase')}><Plus size={15}/>{isInventory ? subpage === 'transfers' ? 'Buat transfer' : 'Penyesuaian stok' : isSales ? 'Proses retur' : 'Buat pesanan'}</button>}</div>
    <div className="phase-three-subnav">{(isInventory ? links.slice(0,4) : isSales ? links.slice(4,7) : links.slice(7)).map(link=><Link key={link.href} href={link.href} className={pathname === link.href ? 'active' : ''}>{link.label}</Link>)}</div>
    {isInventory && <><section className="phase-three-kpis"><article><span>Nilai persediaan</span><b>{rupiah(inventoryValue)}</b><small>berdasarkan harga pokok</small></article><article><span>Jenis produk</span><b>{products.length}</b><small>produk aktif di katalog</small></article><article className={lowStock.length ? 'warning' : ''}><span>Perlu restock</span><b>{lowStock.length}</b><small>produk di bawah batas minimum</small></article><article><span>Pergerakan stok</span><b>{movements.length}</b><small>aktivitas tercatat</small></article></section>
      {subpage === 'low-stock' && <div className="phase-three-alert"><ShieldAlert size={18}/><span><b>Perhatian stok rendah</b><small>Prioritaskan pemesanan produk yang berada di atau di bawah stok minimum.</small></span></div>}
      <section className="panel phase-three-panel"><div className="phase-three-panel-head"><div><h2>{subpage === 'adjustments' ? 'Riwayat penyesuaian stok' : subpage === 'transfers' ? 'Riwayat pergerakan stok' : subpage === 'low-stock' ? 'Produk perlu restock' : 'Posisi persediaan'}</h2><p>{subpage === 'transfers' ? 'Penerimaan, transfer, dan mutasi antar gudang' : 'Saldo stok tersinkron dengan daftar produk dan penyesuaian manual'}</p></div><label className="phase-three-search"><Search size={15}/><input aria-label="Cari produk atau SKU" placeholder="Cari produk atau SKU…" value={query} onChange={event => setQuery(event.target.value)}/></label></div><div className="phase-three-table-wrap"><table className="phase-three-table"><thead>{subpage === 'adjustments' || subpage === 'transfers' ? <tr><th>Produk</th><th>Jenis</th><th>Jumlah</th><th>Alasan</th><th>Gudang</th><th>Tanggal</th></tr> : <tr><th>Produk</th><th>Kategori</th><th>Stok tersedia</th><th>Stok minimum</th><th>HPP / unit</th><th>Nilai stok</th><th>Status</th></tr>}</thead><tbody>{(subpage === 'adjustments' || subpage === 'transfers' ? movements.filter(row => `${row.product} ${row.sku}`.toLowerCase().includes(query.toLowerCase())).map(row => <tr key={row.id}><td><b>{row.product}</b><small>{row.sku}</small></td><td>{row.kind}</td><td className={row.quantity < 0 ? 'negative' : 'positive'}>{row.quantity > 0 ? '+' : ''}{formatQuantity(row.quantity)}</td><td>{row.reason}</td><td>{row.warehouse}</td><td>{new Date(row.date).toLocaleDateString('id-ID')}</td></tr>) : visibleProducts.filter(product => subpage !== 'low-stock' || product.stock <= product.min).map(product => <tr key={product.id}><td><b>{product.name}</b><small>{product.sku}</small>{getProductUnitOptions(product).length > 1 && <small>Kemasan beli: {getProductUnitOptions(product).slice(1).map(unit => `1 ${unit.name} = ${formatQuantity(unit.factor)} ${product.unit}`).join(' · ')}</small>}</td><td>{product.category}</td><td><b>{formatQuantity(product.stock)}</b><small>{product.unit}</small></td><td>{formatQuantity(product.min)} {product.unit}</td><td>{rupiah(product.cost)}<small>per {product.unit}</small></td><td>{rupiah(product.cost * product.stock)}</td><td><span className={`phase-status ${product.stock <= product.min ? 'status-warning' : 'status-good'}`}>{product.stock <= product.min ? 'Perlu restock' : 'Stok aman'}</span></td></tr>))}</tbody></table>{!visibleProducts.length && <div className="phase-three-empty">Tidak ada data yang cocok dengan pencarian.</div>}</div></section>
      <section className="panel phase-three-panel"><div className="phase-three-panel-head"><div><h2>Aktivitas stok terbaru</h2><p>Jejak perubahan persediaan yang tercatat</p></div><Activity size={18}/></div>{movements.length ? <div className="phase-three-movements">{movements.slice(0,5).map(row=><div key={row.id}><span className={row.quantity < 0 ? 'movement-down' : 'movement-up'}>{row.quantity < 0 ? <ArrowDown size={15}/> : <ArrowUp size={15}/>}</span><span><b>{row.kind} · {row.product}</b><small>{row.reason} · {row.warehouse}</small></span><strong className={row.quantity < 0 ? 'negative' : 'positive'}>{row.quantity > 0 ? '+' : ''}{row.quantity}</strong><time>{new Date(row.date).toLocaleDateString('id-ID')}</time></div>)}</div> : <div className="phase-three-empty">Belum ada pergerakan stok. Penyesuaian yang dicatat akan tampil di sini.</div>}</section></>}
    {isSales && <section className="panel phase-three-panel"><div className="phase-three-panel-head"><div><h2>{subpage === 'returns' ? 'Transaksi untuk retur' : subpage === 'invoices' ? 'Daftar faktur' : 'Semua transaksi'}</h2><p>Data berasal dari transaksi kasir Tosmart</p></div><label className="phase-three-search"><Search size={15}/><input aria-label="Cari transaksi" placeholder="Cari nomor transaksi…" value={query} onChange={event => setQuery(event.target.value)}/></label></div><div className="phase-three-table-wrap"><table className="phase-three-table"><thead><tr><th>Nomor transaksi</th><th>Tanggal</th><th>Pelanggan / kasir</th><th>Metode</th><th>Total</th><th>Status</th><th>Aksi</th></tr></thead><tbody>{sales.filter(sale => sale.invoice.toLowerCase().includes(query.toLowerCase())).map(sale=><tr key={sale.invoice}><td><b>{sale.invoice}</b><small>{sale.items?.length || 0} item</small></td><td>{new Date(sale.date).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}</td><td>{sale.customer || 'Pelanggan umum'}<small>{sale.cashier || 'Kasir Tosmart'}</small></td><td>{sale.payment}</td><td><b>{rupiah(sale.total)}</b></td><td><span className={`phase-status ${sale.status === 'Diretur' ? 'status-neutral' : 'status-good'}`}>{sale.status || 'Selesai'}</span></td><td>{canReturnSales && <button className="phase-action" disabled={sale.status === 'Diretur'} onClick={() => { setSelectedSale(sale); setDialog('return') }}>Proses retur</button>}</td></tr>)}</tbody></table>{!sales.length && <div className="phase-three-empty"><ClipboardList size={25}/><b>Belum ada transaksi</b><span>Transaksi yang diselesaikan melalui POS akan otomatis muncul di sini.</span><Link href="/pos">Buka kasir POS</Link></div>}</div></section>}
    {isPurchases && <section className="panel phase-three-panel"><div className="phase-three-panel-head"><div><h2>{subpage === 'suppliers' ? 'Daftar pemasok' : 'Pesanan pembelian'}</h2><p>Lacak status pesanan dan penerimaan stok pemasok</p></div><label className="phase-three-search"><Search size={15}/><input aria-label="Cari pesanan" placeholder="Cari nomor PO atau pemasok…" value={query} onChange={event => setQuery(event.target.value)}/></label></div>{subpage === 'suppliers' ? <div className="phase-three-supplier-list">{[...new Set([...purchases.map(purchase => purchase.supplier), 'PT Pangan Sejahtera','CV Segar Makmur','UD Sumber Rezeki'])].map(supplier=><article key={supplier}><span className="supplier-mark"><Truck size={18}/></span><div><b>{supplier}</b><small>{purchases.filter(purchase => purchase.supplier === supplier).length ? `${purchases.filter(purchase => purchase.supplier === supplier).length} pesanan tercatat` : 'Vendor terdaftar'}</small></div><span className="phase-status status-good">Aktif</span></article>)}</div> : <div className="phase-three-table-wrap"><table className="phase-three-table"><thead><tr><th>Nomor PO</th><th>Pemasok</th><th>Tanggal</th><th>Jumlah</th><th>Total</th><th>Status</th><th>Aksi</th></tr></thead><tbody>{purchases.filter(item => `${item.id} ${item.supplier}`.toLowerCase().includes(query.toLowerCase())).map(purchase=><tr key={purchase.id}><td><b>{purchase.id}</b>{purchase.note && <small>{purchase.note}</small>}</td><td>{purchase.supplier}</td><td>{new Date(purchase.date).toLocaleDateString('id-ID')}</td><td>{purchase.items.map(item => { const product = products.find(row => row.id === item.productId); const factor = Number(item.conversionFactor) || 1; const purchaseUnit = item.purchaseUnit || product?.unit || 'unit'; const stockUnit = item.stockUnit || product?.unit || purchaseUnit; return <span key={item.productId}><b>{formatQuantity(item.quantity)} {purchaseUnit} · {item.name}</b><small>{formatQuantity(item.received)} {purchaseUnit} diterima = {formatQuantity(toStockQuantity(item.received, factor))} {stockUnit}</small><small>{rupiah(item.price)} / {purchaseUnit} · HPP masuk {rupiah(item.price / factor)} / {stockUnit}</small></span>})}</td><td><b>{rupiah(purchase.total)}</b></td><td><span className={`phase-status ${purchase.status === 'Received' ? 'status-good' : 'status-warning'}`}>{purchase.status}</span></td><td><div className="phase-three-actions">{purchase.status !== 'Cancelled' && (purchase.status === 'Pending' ? canApprovePurchases : canReceivePurchases) && <button className="phase-action" disabled={purchase.status === 'Received'} onClick={() => purchase.status === 'Pending' ? approvePurchase(purchase) : openReceive(purchase)}>{purchase.status === 'Received' ? 'Selesai' : purchase.status === 'Pending' ? 'Setujui' : 'Terima stok'}</button>}{canCancelPurchases && <button type="button" className="phase-action" data-testid={`purchase-cancel-${purchase.purchaseId}`} aria-label={`Hapus PO ${purchase.id}`} onClick={() => void cancelPurchase(purchase)}><Trash2 size={14}/>Hapus</button>}</div></td></tr>)}</tbody></table>{!purchases.length && <div className="phase-three-empty"><ShoppingCart size={25}/><b>Belum ada pesanan pembelian</b><span>Buat pesanan untuk memasukkan stok dari pemasok.</span>{canManagePurchasing && <button onClick={() => openDialog('purchase')}>Buat pesanan</button>}</div>}</div>}</section>}
    {notice && <div className="phase-toast" role="status"><Check size={16}/>{notice}</div>}
    {dialog && <div className="phase-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) { setDialog(null); setSelectedSale(null) } }}><section className={`phase-modal phase-three-dialog${dialog === 'purchase' ? ' purchase-dialog' : ''}`} aria-labelledby="phase-three-dialog-title"><div className="phase-modal-head"><div><h2 id="phase-three-dialog-title">{dialog === 'adjust' ? 'Penyesuaian stok' : dialog === 'transfer' ? 'Transfer stok' : dialog === 'purchase' ? 'Pesanan pembelian baru' : dialog === 'receive' ? 'Penerimaan barang' : 'Konfirmasi retur'}</h2><p>{dialog === 'return' ? `Kembalikan item transaksi ${selectedSale?.invoice || ''} ke persediaan.` : 'Lengkapi detail untuk mencatat perubahan operasional.'}</p></div><button aria-label="Tutup dialog" onClick={() => { setDialog(null); setSelectedSale(null) }}><X size={18}/></button></div>{dialog === 'return' ? <><div className="phase-return-summary"><span>Nomor transaksi</span><b>{selectedSale?.invoice}</b><span>Nilai transaksi</span><b>{rupiah(selectedSale?.total || 0)}</b><span>Item yang akan dikembalikan</span><b>{selectedSale?.items?.map(item => `${item.name} × ${item.quantity}`).join(', ') || 'Detail item tidak tersedia'}</b></div><div className="phase-modal-actions"><button onClick={() => { setDialog(null); setSelectedSale(null) }}>Batal</button><button className="export-button" onClick={() => selectedSale && returnSale(selectedSale)}>Konfirmasi retur</button></div></> : <form onSubmit={dialog === 'purchase' ? createPurchase : dialog === 'receive' ? processReceive : saveMovement}><div className="phase-three-form-grid">{dialog !== 'purchase' && <label>Produk<select disabled={dialog === 'receive' && (selectedPurchase?.items.length ?? 0) <= 1} value={form.productId} onChange={event => selectDialogProduct(event.target.value)}>{dialog === 'receive' ? selectedPurchase?.items.map(item => <option key={item.productId} value={item.productId} disabled={item.received >= item.quantity - 0.000001}>{item.name} · sisa {formatQuantity(item.quantity - item.received)} {item.purchaseUnit || item.stockUnit || 'unit'}</option>) : products.map(product => <option key={product.id} value={product.id}>{product.name} · stok {formatQuantity(product.stock)} {product.unit}</option>)}</select></label>}{dialog === 'adjust' && <label>Jenis penyesuaian<select value={form.type} onChange={event => setForm({...form,type:event.target.value})}><option>Tambah stok</option><option>Kurangi stok</option><option>Atur jumlah pasti</option></select></label>}{dialog === 'purchase' && <><label className="full-field">Nama vendor<input required maxLength={120} placeholder="Contoh: PT Pangan Sejahtera" value={form.supplier} onChange={event => setForm({...form,supplier:event.target.value})}/></label><PurchaseLinesEditor products={products} lines={purchaseLines} onChangeLine={updatePurchaseLine} onAddLine={addPurchaseLine} onRemoveLine={index => setPurchaseLines(current => current.filter((_, lineIndex) => lineIndex !== index))}/></>}{dialog !== 'purchase' && <label>{dialog === 'transfer' ? 'Jumlah dipindahkan' : dialog === 'receive' ? 'Jumlah diterima' : form.type === 'Atur jumlah pasti' ? 'Jumlah stok baru' : 'Jumlah unit'}<input type="number" min={dialog === 'receive' ? '0.001' : '1'} max={dialog === 'receive' ? Math.max(0.001, (selectedPurchase?.items.find(item => item.productId === form.productId)?.quantity ?? 1) - (selectedPurchase?.items.find(item => item.productId === form.productId)?.received ?? 0)) : undefined} step={dialog === 'receive' ? '0.001' : '1'} required value={form.quantity} onChange={event => setForm({...form,quantity:event.target.value})}/></label>}{dialog === 'transfer' && <><label>Gudang asal<select value={form.sourceWarehouse} onChange={event => setForm({...form,sourceWarehouse:event.target.value})}><option>Gudang Utama</option><option>Gudang Belakang</option></select></label><label>Gudang tujuan<select value={form.destinationWarehouse} onChange={event => setForm({...form,destinationWarehouse:event.target.value})}><option>Gudang Belakang</option><option>Gudang Utama</option></select></label></>}{dialog !== 'purchase' && <label>Gudang<select value={form.warehouse} onChange={event => setForm({...form,warehouse:event.target.value})}><option>Gudang Utama</option><option>Gudang Belakang</option></select></label>}<label className="full-field">{dialog === 'purchase' ? 'Catatan pesanan' : 'Alasan / catatan'}<input value={form.reason} onChange={event => setForm({...form,reason:event.target.value})} placeholder="Contoh: stok opname, barang rusak…"/></label></div>{dialog === 'purchase' && <div className="purchase-preview" aria-live="polite"><span><b>Ringkasan pesanan</b><small>{purchaseLines.length} produk unik · total dihitung dari seluruh baris pesanan.</small><small>Stok dan HPP produk hanya berubah saat setiap barang diterima.</small></span><strong>Total pesanan {rupiah(Math.round(purchaseTotal))}</strong></div>}{dialog === 'receive' && <div className="purchase-preview" aria-live="polite"><span><b>Ringkasan penerimaan</b><small>{formatQuantity(previewQuantity || 0)} {activePurchaseLine?.purchaseUnit || form.purchaseUnit} × {formatQuantity(previewConversion || 0)} = {formatQuantity(previewStockQuantity)} {previewStockUnit}</small><small>Harga masuk {previewConversion > 0 ? rupiah(previewPurchasePrice / previewConversion) : '—'} / {previewStockUnit} · HPP saat ini {rupiah(activeProduct?.cost || 0)} / {previewStockUnit}</small><small>{projectedHpp === null ? 'Isi jumlah, konversi, dan harga untuk melihat HPP setelah diterima.' : `Estimasi HPP rata-rata setelah diterima: ${rupiah(projectedHpp)} / ${previewStockUnit}`}</small></span><strong>Nilai diterima {rupiah(Math.round((previewQuantity || 0) * (previewPurchasePrice || 0)))}</strong></div>}<div className="phase-modal-actions"><button type="button" onClick={() => setDialog(null)}>Batal</button><button type="submit" className="export-button"><Check size={15}/>{dialog === 'purchase' ? 'Simpan pesanan' : dialog === 'transfer' ? 'Konfirmasi transfer' : dialog === 'receive' ? 'Catat penerimaan' : 'Simpan penyesuaian'}</button></div></form>}</section></div>}
    </main></div></div>
}
