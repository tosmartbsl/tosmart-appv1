'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import useSWR, { useSWRConfig } from 'swr'
import Link from 'next/link'
import { Check, Coffee, Package, Search, Trash2 } from 'lucide-react'
import { AppSidebar, Topbar } from './dashboard-shell'
import { TOSCO_CATEGORY } from '@/lib/tosco'
import { useAuthSession } from '@/components/auth/session-provider'
import { PERMISSIONS } from '@/lib/auth/permission-codes'
import { getRoleHomePath, roleCanAccessRoute, roleHasPermission } from '@/lib/auth/role-permissions'
type SaleItem = { id: string; name: string; sku: string; quantity: number; price: number; category?: string }
type Sale = { invoice: string; date: string; total: number; payment: string; status?: string; orderStatus?: 'waiting' | 'ready' | 'completed'; customer?: string; cashier?: string; items?: SaleItem[] }
type OrderRow = { sale: Sale; toscoItems: SaleItem[]; otherItems: SaleItem[]; toscoTotal: number; toscoQty: number }
type OrdersResponse = { sales: Sale[] }

const currency = (value: number) => `Rp ${value.toLocaleString('id-ID')}`
async function fetchOrders(url: string): Promise<OrdersResponse> {
  const response = await fetch(url, { cache: 'no-store' })
  const payload = await response.json()
  if (!response.ok || !payload.ok) throw new Error(payload.error?.message || 'Gagal memuat daftar pesanan.')
  return payload.data as OrdersResponse
}
const formatDate = (iso: string) => new Date(iso).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })
const formatTime = (iso: string) => `${new Date(iso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })} WIB`
const dateRanges = ['Semua waktu', 'Hari ini', '7 hari terakhir', 'Bulan ini']
const paymentMethods = ['Semua metode', 'Tunai', 'QRIS', 'Debit']

// Kategori item diambil dari data transaksi terbaru; transaksi lama dicocokkan ke katalog produk.
function resolveCategory(item: SaleItem): string {
  return item.category ?? ''
}

export default function OrdersWorkspace() {
  const { user } = useAuthSession()
  const { mutate: mutateCache } = useSWRConfig()
  const canSearchOrders = roleHasPermission(user.role, PERMISSIONS.ordersSearch)
  const canUpdateOrders = roleHasPermission(user.role, PERMISSIONS.ordersUpdate)
  const canCancelOrders = roleHasPermission(user.role, PERMISSIONS.posCancel)
  const canOpenPos = roleCanAccessRoute(user.role, '/pos')
  const [menuOpen, setMenuOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [dateRange, setDateRange] = useState(dateRanges[0])
  const [payment, setPayment] = useState(paymentMethods[0])
  const [notice, setNotice] = useState('')
  const noticeTimer = useRef<number | null>(null)
  useEffect(() => () => { if (noticeTimer.current) window.clearTimeout(noticeTimer.current) }, [])
  const { data, error, isLoading, mutate } = useSWR<OrdersResponse, Error>(user && roleHasPermission(user.role, PERMISSIONS.ordersView) ? '/api/orders' : null, fetchOrders)
  const sales = data?.sales ?? []
  const tell = (message: string) => {
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current)
    setNotice(message)
    noticeTimer.current = window.setTimeout(() => { setNotice(''); noticeTimer.current = null }, 2200)
  }
  const markOrderCompleted = async (invoice: string) => {
    if (!canUpdateOrders) return
    try {
      const response = await fetch('/api/orders', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ invoice, status: 'completed' }) })
      const payload = await response.json()
      if (!response.ok || !payload.ok) throw new Error(payload.error?.message || 'Status pesanan gagal diperbarui.')
      await mutate()
      tell('Status pesanan berhasil disimpan.')
    } catch (error) {
      tell(error instanceof Error ? error.message : 'Status pesanan gagal diperbarui.')
    }
  }
  const deleteOrder = async (invoice: string) => {
    if (!canCancelOrders || !window.confirm(`Hapus permanen transaksi ${invoice}? Rincian transaksi akan dihapus dan stok tunai dipulihkan. Pembayaran non-tunai yang belum direfund akan ditolak.`)) return
    try {
      const response = await fetch('/api/pos', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ invoice }) })
      const payload = await response.json()
      if (!response.ok || !payload.ok) throw new Error(payload.error?.message || 'Pesanan gagal dihapus.')
      await Promise.all([
        mutate(),
        mutateCache((key) => typeof key === 'string' && (key.startsWith('/api/pos') || key.startsWith('/api/catalog') || key.startsWith('/api/orders') || key.startsWith('/api/purchases') || key.startsWith('/api/inventory')), undefined, { revalidate: true }),
      ])
      tell('Transaksi dihapus permanen dan data terkait diperbarui.')
    } catch (error) {
      tell(error instanceof Error ? error.message : 'Pesanan gagal dibatalkan.')
    }
  }
  const rows = useMemo<OrderRow[]>(() => sales.flatMap(sale => {
    const items = sale.items || []
    const toscoItems = items.filter(item => resolveCategory(item) === TOSCO_CATEGORY)
    if (!toscoItems.length) return []
    const otherItems = items.filter(item => !toscoItems.includes(item))
    return [{
      sale,
      toscoItems,
      otherItems,
      toscoTotal: toscoItems.reduce((sum, item) => sum + item.price * item.quantity, 0),
      toscoQty: toscoItems.reduce((sum, item) => sum + item.quantity, 0),
    }]
  }), [sales])
  const visible = useMemo(() => rows.filter(row => {
    const sale = row.sale
    const haystack = `${sale.invoice} ${sale.customer || ''}`.toLowerCase()
    if (query && !haystack.includes(query.toLowerCase())) return false
    if (payment !== paymentMethods[0] && sale.payment !== payment) return false
    if (dateRange === dateRanges[0]) return true
    const created = new Date(sale.date)
    const now = new Date()
    if (dateRange === 'Hari ini') return created.toDateString() === now.toDateString()
    if (dateRange === '7 hari terakhir') return now.getTime() - created.getTime() >= 0 && now.getTime() - created.getTime() <= 7 * 86400000
    return created.getMonth() === now.getMonth() && created.getFullYear() === now.getFullYear()
  }), [rows, query, payment, dateRange])
  const totalCups = visible.reduce((sum, row) => sum + row.toscoQty, 0)
  const totalRevenue = visible.reduce((sum, row) => sum + row.toscoTotal, 0)
  if (!user || isLoading) return <div className="app-loading">Memuat pesanan toko…</div>
  if (error) return <div className="app-loading" role="alert"><p>{error.message}</p><button type="button" onClick={() => void mutate()}>Coba lagi</button></div>
  return <div className="dashboard-app"><AppSidebar open={menuOpen} onClose={() => setMenuOpen(false)} user={user}/><div className="app-main"><Topbar user={user} onMenu={() => setMenuOpen(true)}/><main className="dashboard-content phase-content">
    <div className="dashboard-heading phase-heading"><div><div className="breadcrumb"><Link href={getRoleHomePath(user.role)}>OPERASIONAL TOKO</Link><span>›</span><span>DAFTAR PESANAN</span></div><h1>Daftar Pesanan Kopi Tosco</h1><p>Pantau pesanan kopi yang sudah dibayar dan tandai siap saat selesai dibuat.</p></div></div>
    <section className="product-summary orders-summary" aria-label="Ringkasan pesanan Tosco">
      <div data-testid="orders-metric-tosco-count"><span>Total pesanan Tosco</span><b>{visible.length}</b><small>Transaksi memuat kopi</small></div>
      <div data-testid="orders-metric-tosco-cups"><span>Cup kopi terjual</span><b>{totalCups}</b><small>Total porsi minuman kopi</small></div>
      <div data-testid="orders-metric-tosco-revenue"><span>Omzet kopi Tosco</span><b>{currency(totalRevenue)}</b><small>Subtotal khusus produk Tosco</small></div>
    </section>
    <div className="panel product-table-panel orders-panel">
      <div className="product-toolbar orders-toolbar">
        {canSearchOrders && <label className="product-search"><Search size={16}/><input data-testid="orders-search-input" aria-label="Cari pesanan" placeholder="Cari no. invoice atau pelanggan…" value={query} onChange={event => setQuery(event.target.value)}/></label>}
        {canUpdateOrders && <><select data-testid="orders-filter-date" aria-label="Filter waktu transaksi" value={dateRange} onChange={event => setDateRange(event.target.value)}>{dateRanges.map(option => <option key={option}>{option}</option>)}</select>
        <select data-testid="orders-filter-payment" aria-label="Filter metode pembayaran" value={payment} onChange={event => setPayment(event.target.value)}>{paymentMethods.map(option => <option key={option}>{option}</option>)}</select></>}
        {(query || canUpdateOrders && (dateRange !== dateRanges[0] || payment !== paymentMethods[0])) && <button className="orders-reset" onClick={() => { setQuery(''); setDateRange(dateRanges[0]); setPayment(paymentMethods[0]) }}>Atur ulang</button>}
      </div>
      {visible.length ? <>
        <div className="table-scroll"><table className="product-table orders-table" data-testid="orders-tosco-table">
          <thead><tr><th scope="col">NO. INVOICE</th><th scope="col">WAKTU</th><th scope="col">PELANGGAN</th><th scope="col">ITEM PESANAN</th><th scope="col">TOTAL TRANSAKSI</th><th scope="col">OMZET TOSCO</th><th scope="col">STATUS</th>{canCancelOrders && <th scope="col">AKSI</th>}</tr></thead>
          <tbody>{visible.map(row => <tr key={row.sale.invoice} data-testid={`orders-row-${row.sale.invoice}`}>
            <td><b>{row.sale.invoice}</b><br/><small data-testid="order-payment-method">{row.sale.payment}</small></td>
            <td>{formatDate(row.sale.date)}<br/><small>{formatTime(row.sale.date)}</small></td>
            <td>{row.sale.customer || 'Pelanggan umum'}</td>
            <td><div className="order-items">{row.toscoItems.map(item => <span key={`tosco-${item.id}-${item.sku}`} className="coffee-badge" data-testid="order-coffee-badge"><Coffee size={12}/>{item.name} × {item.quantity}</span>)}{row.otherItems.map(item => <span key={`other-${item.id}-${item.sku}`} className="muted-item-tag"><Package size={11}/>{item.name} × {item.quantity}</span>)}</div></td>
            <td><b>{currency(row.sale.total)}</b></td>
            <td><b className="tosco-amount">{currency(row.toscoTotal)}</b><br/><small>{row.toscoQty} cup kopi</small></td>
            <td><div className="order-status-cell"><span data-testid={`orders-status-${row.sale.invoice}`} className={`order-status-badge ${row.sale.orderStatus === 'waiting' ? 'is-waiting' : row.sale.orderStatus === 'completed' ? 'is-completed' : 'is-ready'}`}>{row.sale.orderStatus === 'waiting' ? 'Dalam pembuatan' : row.sale.orderStatus === 'completed' ? 'Selesai' : row.sale.orderStatus === 'ready' ? 'Siap diambil' : row.sale.status || 'Selesai'}</span>{canUpdateOrders && row.sale.orderStatus === 'waiting' && <button type="button" className="order-ready-button" data-testid={`orders-ready-${row.sale.invoice}`} aria-label={`Tandai pesanan ${row.sale.invoice} siap diambil`} onClick={() => void markOrderCompleted(row.sale.invoice)}><Check size={13}/>Tandai siap</button>}</div></td>{canCancelOrders && <td><button type="button" className="order-ready-button" data-testid={`orders-cancel-${row.sale.invoice}`} aria-label={`Hapus permanen transaksi ${row.sale.invoice}`} onClick={() => void deleteOrder(row.sale.invoice)}><Trash2 size={13}/>Hapus permanen</button></td>}
          </tr>)}</tbody>
        </table></div>
        <div className="table-bottom">Menampilkan {visible.length} pesanan kategori Tosco <span>Item non-kopi tetap ditampilkan sebagai bagian transaksi</span></div>
      </> : <div className="orders-empty" data-testid="orders-empty-state"><span className="orders-empty-icon"><Coffee size={26}/></span><b>Belum ada transaksi kopi Tosco</b><p>Transaksi kasir POS yang memesan menu kategori Tosco akan otomatis tercatat dan tersaring di halaman ini.</p>{canOpenPos && <Link href="/pos" className="export-button" data-testid="orders-empty-pos-button" onClick={() => tell('Pilih menu kopi di katalog Kasir POS lalu selesaikan pembayaran.')}>Buat pesanan kopi di POS</Link>}</div>}
    </div>
    {notice && <div className="phase-toast orders-toast" role="status" aria-live="polite" data-testid="orders-toast"><span className="orders-toast-icon"><Check size={15}/></span><span>{notice}</span><span className="orders-toast-progress" aria-hidden="true"/></div>}
  </main></div></div>
}
