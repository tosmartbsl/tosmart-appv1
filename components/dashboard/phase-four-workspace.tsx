'use client'

import { useEffect, useMemo, useState } from 'react'
import useSWR from 'swr'
import { usePathname, useRouter } from 'next/navigation'
import { Activity, ArrowDownRight, ArrowUpRight, CalendarDays, Check, ChevronRight, CircleDollarSign, Download, Plus, Search, ShieldCheck, ShoppingCart, Trash2, Users, Wallet, X } from 'lucide-react'
import { AppSidebar, Topbar } from './dashboard-shell'
import { TOSCO_CATEGORY } from '@/lib/tosco'
import { useAuthSession } from '@/components/auth/session-provider'
type Customer = { id: string; name: string; email: string; phone: string; group: string; points: number; purchases: number; credit: number; active: boolean }
type Employee = { id: string; name: string; email: string; role: string; shift: string; active: boolean }
type Expense = { id: string; title: string; category: string; amount: number; date: string; method: string }
type ProfitLossSaleItem = SaleItem & { hpp?: number; returnedQuantity?: number; returnedRestockedQuantity?: number }
type SaleItem = { name?: string; sku?: string; quantity?: number; price?: number; category?: string; hpp?: number; returnedQuantity?: number; returnedRestockedQuantity?: number }
type Sale = { invoice: string; date: string; total: number; subtotal?: number; discountTotal?: number; taxTotal?: number; cashRoundingAmount?: number; payment: string; customer?: string; cashier?: string; status?: string; cancelled?: boolean; items?: SaleItem[] }
type ClassifiedSale = { sale: Sale; toscoTotal: number; nonToscoTotal: number; toscoQuantity: number; nonToscoQuantity: number; hasTosco: boolean; hasNonTosco: boolean }
type Purchase = { id: string; supplier: string; date: string; total: number; status?: string }
const customerSeed: Customer[] = [
  { id: 'CUS-001', name: 'Siti Rahmawati', email: 'siti.rahma@email.id', phone: '0812-3456-7890', group: 'Pelanggan setia', points: 1240, purchases: 4850000, credit: 0, active: true },
  { id: 'CUS-002', name: 'Budi Santoso', email: 'budi.s@email.id', phone: '0813-2200-1122', group: 'Retail', points: 320, purchases: 1760000, credit: 125000, active: true },
  { id: 'CUS-003', name: 'Warung Berkah', email: 'berkah@email.id', phone: '0821-9900-1122', group: 'Grosir', points: 780, purchases: 8240000, credit: 450000, active: true },
  { id: 'CUS-004', name: 'Dewi Anggraini', email: 'dewi.a@email.id', phone: '0857-1100-2200', group: 'Pelanggan setia', points: 2150, purchases: 6390000, credit: 0, active: true },
]
const employeeSeed: Employee[] = [
  { id: 'EMP-001', name: 'Andi Pratama', email: 'andi@tosmart.id', role: 'Admin', shift: 'Pagi · 08.00–16.00', active: true },
  { id: 'EMP-002', name: 'Maya Lestari', email: 'maya@tosmart.id', role: 'Kasir', shift: 'Siang · 12.00–20.00', active: true },
  { id: 'EMP-003', name: 'Rizky Hidayat', email: 'rizky@tosmart.id', role: 'Staf inventori', shift: 'Pagi · 08.00–16.00', active: true },
]
const nav = [
  { href: '/reports', label: 'Laporan', icon: CircleDollarSign },
]
const idr = (amount: number) => `Rp ${amount.toLocaleString('id-ID')}`
const load = <T,>(key: string, fallback: T): T => { try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) as T : fallback } catch { return fallback } }
type SalesResponse = { sales: Sale[]; truncated?: boolean }
type PurchasesResponse = { purchases: Purchase[]; truncated?: boolean }

async function fetchReportData<T>(url: string): Promise<T> {
  const response = await fetch(url, { cache: 'no-store' })
  const payload = await response.json()
  if (!response.ok || !payload.ok) throw new Error(payload.error?.message || 'Data laporan gagal dimuat.')
  return payload.data as T
}

function getReportDateWindow(range: string) {
  const now = new Date()
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  const end = new Date(start)
  end.setDate(end.getDate() + 1)
  if (range === '7 hari terakhir') start.setDate(start.getDate() - 6)
  if (range === 'Bulan ini') {
    start.setDate(1)
    end.setDate(1)
    end.setMonth(end.getMonth() + 1)
  }
  if (range === 'Tahun ini') {
    start.setMonth(0, 1)
    end.setMonth(0, 1)
    end.setFullYear(end.getFullYear() + 1)
  }
  return { from: start.toISOString(), to: end.toISOString() }
}

function isToscoItem(item: SaleItem) {
  return item.category?.trim().toLocaleLowerCase('id-ID') === TOSCO_CATEGORY.toLocaleLowerCase('id-ID')
    || item.sku?.trim().toLocaleUpperCase('id-ID').startsWith('TSC-') === true
}

function classifySale(sale: Sale): ClassifiedSale {
  const items = sale.items || []
  if (!items.length) {
    return { sale, toscoTotal: 0, nonToscoTotal: Number(sale.total) || 0, toscoQuantity: 0, nonToscoQuantity: 0, hasTosco: false, hasNonTosco: true }
  }

  return items.reduce<ClassifiedSale>((totals, item) => {
    const quantity = Number(item.quantity) || 0
    const amount = (Number(item.price) || 0) * quantity
    if (isToscoItem(item)) {
      totals.toscoTotal += amount
      totals.toscoQuantity += quantity
      totals.hasTosco = true
    } else {
      totals.nonToscoTotal += amount
      totals.nonToscoQuantity += quantity
      totals.hasNonTosco = true
    }
    return totals
  }, { sale, toscoTotal: 0, nonToscoTotal: 0, toscoQuantity: 0, nonToscoQuantity: 0, hasTosco: false, hasNonTosco: false })
}

function isInReportRange(value: string, range: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return false

  const now = new Date()
  let start = new Date(now)
  let end = new Date(now)
  start.setHours(0, 0, 0, 0)
  end.setHours(0, 0, 0, 0)
  end.setDate(end.getDate() + 1)

  if (range === '7 hari terakhir') {
    start.setDate(start.getDate() - 6)
  } else if (range === 'Bulan ini') {
    start = new Date(now.getFullYear(), now.getMonth(), 1)
    end = new Date(now.getFullYear(), now.getMonth() + 1, 1)
  } else if (range === 'Tahun ini') {
    start = new Date(now.getFullYear(), 0, 1)
    end = new Date(now.getFullYear() + 1, 0, 1)
  }

  return date >= start && date < end
}

export default function PhaseFourWorkspace() {
  const pathname = usePathname()
  const router = useRouter()
  const { user } = useAuthSession()
  const [ready, setReady] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [customers, setCustomers] = useState<Customer[]>(customerSeed)
  const [employees, setEmployees] = useState<Employee[]>(employeeSeed)
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [query, setQuery] = useState('')
  const [notice, setNotice] = useState('')
  const [modal, setModal] = useState(false)
  const [registerOpen, setRegisterOpen] = useState(false)
  const [openingCash, setOpeningCash] = useState('')
  const [closingCash, setClosingCash] = useState('')
  const [range, setRange] = useState('Bulan ini')
  const [customerForm, setCustomerForm] = useState({ name: '', email: '', phone: '', group: 'Retail' })
  const [employeeForm, setEmployeeForm] = useState({ name: '', email: '', role: 'Kasir', shift: 'Pagi · 08.00–16.00' })
  const [expenseForm, setExpenseForm] = useState({ title: '', category: 'Operasional', amount: '', method: 'Tunai' })
  const module = nav.find(item => item.href === pathname)?.label || 'Pelanggan'
  const isReportsPage = pathname === '/reports'
  const canViewPurchasingReports = isReportsPage
  const isFinancePage = pathname === '/finance'
  const transactionRange = isFinancePage ? 'Bulan ini' : range
  const reportWindow = useMemo(() => getReportDateWindow(transactionRange), [transactionRange])
  const reportQuery = `from=${encodeURIComponent(reportWindow.from)}&to=${encodeURIComponent(reportWindow.to)}`
  const { data: salesData, error: salesError, mutate: mutateSales } = useSWR<SalesResponse, Error>(isReportsPage || isFinancePage ? `/api/pos?${reportQuery}` : null, fetchReportData)
  const { data: purchasesData, error: purchasesError, mutate: mutatePurchases } = useSWR<PurchasesResponse, Error>(isReportsPage && canViewPurchasingReports ? `/api/purchases?${reportQuery}` : null, fetchReportData)
  const sales = (salesData?.sales ?? []).filter(sale => !sale.cancelled)
  const purchases = purchasesData?.purchases ?? []
  const reportError = salesError || (isReportsPage ? purchasesError : undefined)
  const reportTruncated = Boolean(salesData?.truncated || purchasesData?.truncated)

  useEffect(() => {
    setCustomers(load('tosmart-customers', customerSeed))
    setEmployees(load('tosmart-employees', employeeSeed))
    setExpenses(load('tosmart-expenses', []))
    setRegisterOpen(load('tosmart-register-open', false))
    setOpeningCash(load('tosmart-register-opening', ''))
    setReady(true)
  }, [])
  useEffect(() => { if (ready) localStorage.setItem('tosmart-customers', JSON.stringify(customers)) }, [customers, ready])
  useEffect(() => { if (ready) localStorage.setItem('tosmart-employees', JSON.stringify(employees)) }, [employees, ready])
  useEffect(() => { if (ready) localStorage.setItem('tosmart-expenses', JSON.stringify(expenses)) }, [expenses, ready])
  useEffect(() => { if (ready) localStorage.setItem('tosmart-register-open', JSON.stringify(registerOpen)) }, [registerOpen, ready])
  useEffect(() => { if (ready) localStorage.setItem('tosmart-register-opening', JSON.stringify(openingCash)) }, [openingCash, ready])

  const tell = (message: string) => { setNotice(message); window.setTimeout(() => setNotice(''), 2800) }
  const monthSales = useMemo(() => sales.filter(sale => new Date(sale.date).getMonth() === new Date().getMonth() && new Date(sale.date).getFullYear() === new Date().getFullYear()), [sales])
  const totalSales = monthSales.reduce((sum, sale) => sum + sale.total, 0)
  const totalExpense = expenses.filter(item => new Date(item.date).getMonth() === new Date().getMonth()).reduce((sum, item) => sum + item.amount, 0)
  const reportSales = useMemo(() => sales
    .filter(sale => isInReportRange(sale.date, range))
    .sort((first, second) => new Date(second.date).getTime() - new Date(first.date).getTime()), [sales, range])
  const reportPurchases = useMemo(() => purchases.filter(purchase => purchase.status !== 'Cancelled' && isInReportRange(purchase.date, range)), [purchases, range])
  const reportExpenses = useMemo(() => expenses.filter(expense => isInReportRange(expense.date, range)), [expenses, range])
  const classifiedSales = useMemo(() => reportSales.map(classifySale), [reportSales])
  const toscoSales = useMemo(() => classifiedSales.filter(sale => sale.hasTosco), [classifiedSales])
  const nonToscoSales = useMemo(() => classifiedSales.filter(sale => sale.hasNonTosco), [classifiedSales])
  const reportTotalSales = reportSales.reduce((sum, sale) => sum + (Number(sale.total) || 0), 0)
  const reportTotalCashRounding = reportSales.reduce((sum, sale) => sum + (Number(sale.cashRoundingAmount) || 0), 0)
  const reportTotalPurchases = reportPurchases.reduce((sum, purchase) => sum + (Number(purchase.total) || 0), 0)
  const reportTotalExpense = reportExpenses.reduce((sum, expense) => sum + (Number(expense.amount) || 0), 0)
  const reportGrossSales = reportSales.reduce((sum, sale) => sum + (Number(sale.subtotal) || Math.max(0, (Number(sale.total) || 0) - (Number(sale.cashRoundingAmount) || 0) - (Number(sale.taxTotal) || 0))), 0)
  const reportDiscounts = reportSales.reduce((sum, sale) => sum + (Number(sale.discountTotal) || 0), 0)
  const reportReturns = reportSales.reduce((sum, sale) => sum + (sale.items || []).reduce((itemSum, item) => itemSum + (Number(item.price) || 0) * (Number(item.returnedQuantity) || 0), 0), 0)
  const reportHpp = reportSales.reduce((sum, sale) => sum + (sale.items || []).reduce((itemSum, item) => itemSum + (Number(item.hpp) || 0) * Math.max(0, (Number(item.quantity) || 0) - (Number(item.returnedRestockedQuantity) || 0)), 0), 0)
  const reportNetRevenue = reportGrossSales - reportDiscounts - reportReturns + reportTotalCashRounding
  const reportGrossProfit = reportNetRevenue - reportHpp
  const reportOperatingProfit = reportGrossProfit - reportTotalExpense
  const toscoRevenue = toscoSales.reduce((sum, sale) => sum + sale.toscoTotal, 0)
  const nonToscoRevenue = nonToscoSales.reduce((sum, sale) => sum + sale.nonToscoTotal, 0)
  const toscoQuantity = toscoSales.reduce((sum, sale) => sum + sale.toscoQuantity, 0)
  const nonToscoQuantity = nonToscoSales.reduce((sum, sale) => sum + sale.nonToscoQuantity, 0)
  const toscoPaymentSummary = {
    cash: toscoSales.filter(row => row.sale.payment === 'Tunai').reduce((sum, row) => sum + row.toscoTotal, 0),
    qris: toscoSales.filter(row => row.sale.payment === 'QRIS').reduce((sum, row) => sum + row.toscoTotal, 0),
  }
  const tosmartPaymentSummary = {
    cash: nonToscoSales.filter(row => row.sale.payment === 'Tunai').reduce((sum, row) => sum + row.nonToscoTotal, 0),
    qris: nonToscoSales.filter(row => row.sale.payment === 'QRIS').reduce((sum, row) => sum + row.nonToscoTotal, 0),
  }
  const filteredCustomers = customers.filter(item => `${item.name} ${item.email} ${item.phone}`.toLowerCase().includes(query.toLowerCase()))
  const filteredEmployees = employees.filter(item => `${item.name} ${item.email} ${item.role}`.toLowerCase().includes(query.toLowerCase()))
  const addCustomer = (event: React.FormEvent) => { event.preventDefault(); const name = customerForm.name.trim(); if (!name || !customerForm.phone.trim()) { tell('Nama dan nomor telepon wajib diisi.'); return } if (customers.some(item => item.phone === customerForm.phone.trim())) { tell('Nomor telepon tersebut sudah terdaftar.'); return } setCustomers(current => [{ ...customerForm, id: `CUS-${Date.now()}`, name, email: customerForm.email.trim(), phone: customerForm.phone.trim(), points: 0, purchases: 0, credit: 0, active: true }, ...current]); setCustomerForm({ name: '', email: '', phone: '', group: 'Retail' }); setModal(false); tell('Pelanggan baru berhasil ditambahkan.') }
  const addEmployee = (event: React.FormEvent) => { event.preventDefault(); const name = employeeForm.name.trim(); if (!name || !employeeForm.email.trim()) { tell('Nama dan email karyawan wajib diisi.'); return } setEmployees(current => [{ ...employeeForm, id: `EMP-${Date.now()}`, name, email: employeeForm.email.trim(), active: true }, ...current]); setEmployeeForm({ name: '', email: '', role: 'Kasir', shift: 'Pagi · 08.00–16.00' }); setModal(false); tell('Karyawan berhasil ditambahkan.') }
  const addExpense = (event: React.FormEvent) => { event.preventDefault(); const amount = Number(expenseForm.amount); if (!expenseForm.title.trim() || !Number.isFinite(amount) || amount <= 0) { tell('Lengkapi nama dan nominal pengeluaran dengan benar.'); return } setExpenses(current => [{ ...expenseForm, id: `EXP-${Date.now()}`, amount, date: new Date().toISOString() }, ...current]); setExpenseForm({ title: '', category: 'Operasional', amount: '', method: 'Tunai' }); setModal(false); tell('Pengeluaran berhasil dicatat.') }
  const exportCsv = (rows: string[][], filename: string) => { const csv = rows.map(row => row.map(value => `"${String(value).replaceAll('"', '""')}"`).join(',')).join('\n'); const blob = new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8;' }); const url = URL.createObjectURL(blob); const anchor = document.createElement('a'); anchor.href = url; anchor.download = filename; anchor.click(); URL.revokeObjectURL(url) }
    if (!ready || !user) return <div className="app-loading">Menyiapkan Tosmart…</div>
  if ((isReportsPage && !reportError && (!salesData || (canViewPurchasingReports && !purchasesData))) || (isFinancePage && !salesData && !salesError)) return <div className="app-loading">Memuat transaksi untuk laporan…</div>
  if ((isReportsPage || isFinancePage) && reportError) return <div className="app-loading" role="alert"><p>{reportError.message}</p><button type="button" onClick={() => { void mutateSales(); if (isReportsPage) void mutatePurchases() }}>Coba lagi</button></div>

  return <div className={`dashboard-app${sidebarCollapsed ? ' sidebar-collapsed' : ''}`}>
<AppSidebar open={menuOpen} onClose={() => setMenuOpen(false)} user={user} collapsed={sidebarCollapsed} onToggle={() => setSidebarCollapsed(current => !current)}/><div className="app-main"><Topbar user={user} onMenu={() => setMenuOpen(true)}/><main className="dashboard-content phase-content phase-four"><div className="dashboard-heading phase-heading"><div><div className="breadcrumb"><span>OPERASIONAL TOKO</span><ChevronRight size={13}/><span>PHASE 4</span></div><h1>{module}</h1><p>{module === 'Pelanggan' ? 'Bangun hubungan jangka panjang dan pantau nilai pelanggan.' : module === 'Karyawan' ? 'Kelola tim, peran, jadwal kerja, dan akses operasional.' : module === 'Keuangan' ? 'Pantau kas, pembayaran, dan pengeluaran operasional toko.' : module === 'Laporan' ? 'Analisis performa penjualan, pembelian, dan persediaan.' : 'Kelola aktivitas operasional toko.'}</p></div>{(pathname === '/customers' || pathname === '/employees') && <button className="export-button" onClick={() => setModal(true)}><Plus size={15}/>{pathname === '/customers' ? 'Tambah pelanggan' : 'Tambah karyawan'}</button>}{pathname === '/finance' && <button className="export-button" onClick={() => { setModal(true) }}><Plus size={15}/>Catat pengeluaran</button>}</div>
    {pathname !== '/reports' && <nav className="phase-four-nav" aria-label="Modul Phase 4">{nav.map(({ href, label, icon: Icon }) => <a key={href} href={href} className={pathname === href ? 'active' : ''}><Icon size={15}/>{label}</a>)}</nav>}
    {pathname === '/customers' && <><Kpis items={[["Pelanggan terdaftar", String(customers.length), Users], ['Poin loyalitas', customers.reduce((sum, c) => sum + c.points, 0).toLocaleString('id-ID'), ShieldCheck], ['Total pembelian', idr(customers.reduce((sum, c) => sum + c.purchases, 0)), CircleDollarSign], ['Kredit berjalan', idr(customers.reduce((sum, c) => sum + c.credit, 0)), Wallet]]}/><section className="panel p4-panel"><PanelHeader title="Daftar pelanggan" subtitle="Profil, grup pelanggan, loyalitas, dan saldo kredit" query={query} setQuery={setQuery} placeholder="Cari nama, email, atau telepon…"/><div className="p4-table-wrap"><table className="p4-table"><thead><tr><th>Pelanggan</th><th>Grup</th><th>Poin</th><th>Total belanja</th><th>Kredit</th><th>Status</th><th>Aksi</th></tr></thead><tbody>{filteredCustomers.map(customer => <tr key={customer.id}><td><b>{customer.name}</b><small>{customer.email} · {customer.phone}</small></td><td><span className="p4-badge">{customer.group}</span></td><td>{customer.points.toLocaleString('id-ID')} poin</td><td><b>{idr(customer.purchases)}</b></td><td className={customer.credit ? 'p4-warning' : ''}>{idr(customer.credit)}</td><td><span className="phase-status status-good">Aktif</span></td><td><button className="p4-icon-action" aria-label={`Hapus ${customer.name}`} onClick={() => { if (window.confirm(`Hapus pelanggan ${customer.name}?`)) { setCustomers(current => current.filter(item => item.id !== customer.id)); tell('Data pelanggan dihapus.') } }}><Trash2 size={15}/></button></td></tr>)}</tbody></table>{!filteredCustomers.length && <EmptyState text="Pelanggan tidak ditemukan. Tambahkan pelanggan baru untuk memulai."/>}</div></section></>}
    {pathname === '/employees' && <><Kpis items={[["Karyawan aktif", String(employees.filter(item => item.active).length), Users], ['Peran tersedia', '5', ShieldCheck], ['Jadwal hari ini', String(employees.length), CalendarDays], ['Kehadiran', `${employees.length ? Math.round(employees.filter(item => item.active).length / employees.length * 100) : 0}%`, Activity]]}/><section className="panel p4-panel"><PanelHeader title="Tim toko" subtitle="Daftar staf, peran, dan jadwal shift" query={query} setQuery={setQuery} placeholder="Cari nama, email, atau peran…"/><div className="p4-table-wrap"><table className="p4-table"><thead><tr><th>Karyawan</th><th>ID staf</th><th>Peran</th><th>Shift kerja</th><th>Status</th><th>Aksi</th></tr></thead><tbody>{filteredEmployees.map(employee => <tr key={employee.id}><td><b>{employee.name}</b><small>{employee.email}</small></td><td>{employee.id}</td><td><span className="p4-badge">{employee.role}</span></td><td>{employee.shift}</td><td><span className="phase-status status-good">Aktif</span></td><td><button className="p4-icon-action" aria-label={`Hapus ${employee.name}`} onClick={() => { if (window.confirm(`Hapus karyawan ${employee.name}?`)) { setEmployees(current => current.filter(item => item.id !== employee.id)); tell('Data karyawan dihapus.') } }}><Trash2 size={15}/></button></td></tr>)}</tbody></table>{!filteredEmployees.length && <EmptyState text="Karyawan tidak ditemukan."/>}</div></section><section className="panel p4-panel"><div className="p4-panel-heading"><div><h2>Peran & hak akses</h2><p>Ringkasan hak akses operasional berdasarkan tanggung jawab.</p></div></div><div className="permission-grid">{[['Super Admin','Akses penuh ke seluruh modul'],['Admin','Laporan, pembelian, dan operasional'],['Manajer','Produk, inventori, pembelian, laporan'],['Kasir','POS, pelanggan, dan transaksi'],['Staf inventori','Stok, penyesuaian, dan penerimaan']].map(([role, detail]) => <article key={role}><span><ShieldCheck size={16}/></span><b>{role}</b><small>{detail}</small></article>)}</div></section></>}
    {pathname === '/finance' && <><Kpis items={[["Penjualan bulan ini", idr(totalSales), CircleDollarSign], ['Pengeluaran bulan ini', idr(totalExpense), ArrowDownRight], ['Laba operasional', idr(totalSales - totalExpense), ArrowUpRight], ['Status kasir', registerOpen ? 'Kasir terbuka' : 'Kasir tertutup', Wallet]]}/><div className="finance-grid"><section className="panel finance-register"><div className="p4-panel-heading"><div><h2>Kasir & saldo kas</h2><p>{registerOpen ? 'Sesi kasir sedang berjalan.' : 'Buka register untuk memulai pencatatan kas harian.'}</p></div><span className={`register-indicator ${registerOpen ? 'is-open' : ''}`}>{registerOpen ? 'Terbuka' : 'Tertutup'}</span></div>{registerOpen ? <><label className="p4-field">Uang saat tutup (Rp)<input type="number" min="0" value={closingCash} onChange={event => setClosingCash(event.target.value)} placeholder="Masukkan hasil hitung kas"/></label><div className="register-summary"><span>Modal awal <b>{idr(Number(openingCash) || 0)}</b></span><span>Penjualan tunai <b>{idr(monthSales.filter(sale => sale.payment === 'Tunai').reduce((sum, sale) => sum + sale.total, 0))}</b></span><span>Pengeluaran tunai <b>{idr(expenses.filter(item => item.method === 'Tunai').reduce((sum, item) => sum + item.amount, 0))}</b></span></div><button className="export-button p4-full-button" onClick={() => { if (!closingCash || Number(closingCash) < 0) { tell('Masukkan jumlah kas saat penutupan.'); return } const expected = (Number(openingCash) || 0) + monthSales.filter(sale => sale.payment === 'Tunai').reduce((sum, sale) => sum + sale.total, 0) - expenses.filter(item => item.method === 'Tunai').reduce((sum, item) => sum + item.amount, 0); const difference = Number(closingCash) - expected; tell(`Kas ditutup. Selisih ${difference >= 0 ? '+' : ''}${idr(difference)}.`); setRegisterOpen(false); setClosingCash('') }}>Tutup kasir & hitung selisih</button></> : <><label className="p4-field">Modal awal (Rp)<input type="number" min="0" value={openingCash} onChange={event => setOpeningCash(event.target.value)} placeholder="Contoh: 500000"/></label><button className="export-button p4-full-button" onClick={() => { if (!openingCash || Number(openingCash) < 0) { tell('Masukkan jumlah modal awal untuk membuka kasir.'); return } setRegisterOpen(true); setClosingCash(''); tell('Register kasir berhasil dibuka.') }}>Buka register kasir</button></>}</section><section className="panel p4-finance-note"><div className="p4-panel-heading"><div><h2>Ringkasan keuangan</h2><p>Performa periode berjalan</p></div><CircleDollarSign size={18}/></div><div className="finance-net"><span>Estimasi laba operasional</span><b>{idr(totalSales - totalExpense)}</b><small>Penjualan POS dikurangi pengeluaran tercatat</small></div><div className="finance-mini-row"><span><i className="finance-dot sales-dot"/>Pemasukan penjualan</span><b>{idr(totalSales)}</b></div><div className="finance-mini-row"><span><i className="finance-dot expense-dot"/>Pengeluaran</span><b>{idr(totalExpense)}</b></div></section></div><section className="panel p4-panel"><PanelHeader title="Pengeluaran operasional" subtitle="Pencatatan biaya yang mengurangi kas dan laba toko"/><div className="p4-table-wrap"><table className="p4-table"><thead><tr><th>Deskripsi</th><th>Kategori</th><th>Tanggal</th><th>Metode</th><th>Nominal</th><th>Aksi</th></tr></thead><tbody>{expenses.map(item => <tr key={item.id}><td><b>{item.title}</b></td><td>{item.category}</td><td>{new Date(item.date).toLocaleDateString('id-ID')}</td><td>{item.method}</td><td><b>{idr(item.amount)}</b></td><td><button className="p4-icon-action" aria-label={`Hapus pengeluaran ${item.title}`} onClick={() => { if (window.confirm('Hapus catatan pengeluaran ini?')) { setExpenses(current => current.filter(expense => expense.id !== item.id)); tell('Pengeluaran dihapus.') } }}><Trash2 size={15}/></button></td></tr>)}</tbody></table>{!expenses.length && <EmptyState text="Belum ada pengeluaran. Gunakan tombol Catat pengeluaran untuk menambahkan transaksi biaya."/>}</div></section></>}
    {pathname === '/reports' && <>{reportTruncated && <p className="p4-warning" role="status">Laporan hanya menampilkan 5.000 transaksi teratas untuk periode ini. Persempit periode agar data tampil lengkap.</p>}<div className="report-controls"><label className="report-range"><CalendarDays size={15}/><select value={range} onChange={event => setRange(event.target.value)}><option>Hari ini</option><option>7 hari terakhir</option><option>Bulan ini</option><option>Tahun ini</option></select></label><button className="export-button" onClick={() => exportCsv([['Jenis laporan','Tanggal','Nomor / nama','Nilai'], ...classifiedSales.flatMap(sale => [
        ...(sale.hasTosco ? [['Penjualan Tosco', new Date(sale.sale.date).toLocaleDateString('id-ID'), sale.sale.invoice, String(sale.toscoTotal)]] : []),
        ...(sale.hasNonTosco ? [['Penjualan Tosmart', new Date(sale.sale.date).toLocaleDateString('id-ID'), sale.sale.invoice, String(sale.nonToscoTotal)]] : []),
        ...(Number(sale.sale.cashRoundingAmount) > 0 ? [['Pendapatan pembulatan tunai', new Date(sale.sale.date).toLocaleDateString('id-ID'), sale.sale.invoice, String(sale.sale.cashRoundingAmount)]] : []),
      ]), ...(canViewPurchasingReports ? reportPurchases.map(purchase => ['Pembelian', new Date(purchase.date).toLocaleDateString('id-ID'), `${purchase.id} · ${purchase.supplier}`, String(purchase.total)]) : []), ...(canViewPurchasingReports ? reportExpenses.map(item => ['Pengeluaran', new Date(item.date).toLocaleDateString('id-ID'), item.title, String(-item.amount)]) : [])], 'tosmart-laporan.csv')}><Download size={15}/>Ekspor CSV</button><button className="p4-secondary-button" onClick={() => window.print()}>Cetak laporan</button></div><Kpis items={canViewPurchasingReports ? [["Total penerimaan", idr(reportTotalSales), CircleDollarSign], ['Transaksi tercatat', String(reportSales.length), Activity], ['Rata-rata transaksi', idr(reportSales.length ? Math.round(reportTotalSales / reportSales.length) : 0), ArrowUpRight], ['Estimasi laba operasional', idr(reportOperatingProfit), Wallet], ['Nilai pembelian stok', idr(reportTotalPurchases), ShoppingCart]] : [["Total penerimaan", idr(reportTotalSales), CircleDollarSign], ['Transaksi tercatat', String(reportSales.length), Activity], ['Rata-rata transaksi', idr(reportSales.length ? Math.round(reportTotalSales / reportSales.length) : 0), ArrowUpRight]]}/><section className="report-channel-grid" aria-label="Laporan penjualan Tosco dan Tosmart"><article className="panel report-channel-card" data-testid="report-sales-tosco"><div className="p4-panel-heading"><div><h2>Penjualan Tosco</h2><p>Subtotal khusus item kategori Tosco · {range.toLocaleLowerCase('id-ID')}</p></div><span className="report-period">{toscoSales.length} transaksi</span></div><div className="report-channel-metrics"><div><span>Omzet</span><b>{idr(toscoRevenue)}</b></div><div><span>Transaksi</span><b>{toscoSales.length.toLocaleString('id-ID')}</b></div><div><span>Cup terjual</span><b>{toscoQuantity.toLocaleString('id-ID')}</b></div></div><div className="report-payment-summary"><div><span><i className="report-payment-dot cash"/>Tunai</span><b>{idr(toscoPaymentSummary.cash)}</b></div><div><span><i className="report-payment-dot qris"/>QRIS</span><b>{idr(toscoPaymentSummary.qris)}</b></div></div><div className="report-channel-list">{toscoSales.slice(0, 5).map(row => <div className="report-channel-row" key={`tosco-${row.sale.invoice}`}><span><b>{row.sale.invoice}</b><small>{new Date(row.sale.date).toLocaleDateString('id-ID')}</small></span><b>{idr(row.toscoTotal)}</b></div>)}{!toscoSales.length && <p className="report-channel-empty">Belum ada transaksi Tosco pada periode ini.</p>}</div></article><article className="panel report-channel-card" data-testid="report-sales-tosmart"><div className="p4-panel-heading"><div><h2>Penjualan Tosmart</h2><p>Subtotal produk toko selain kategori Tosco · {range.toLocaleLowerCase('id-ID')}</p></div><span className="report-period">{nonToscoSales.length} transaksi</span></div><div className="report-channel-metrics"><div><span>Omzet</span><b>{idr(nonToscoRevenue)}</b></div><div><span>Transaksi</span><b>{nonToscoSales.length.toLocaleString('id-ID')}</b></div><div><span>Unit terjual</span><b>{nonToscoQuantity.toLocaleString('id-ID')}</b></div></div><div className="report-payment-summary"><div><span><i className="report-payment-dot cash"/>Tunai</span><b>{idr(tosmartPaymentSummary.cash)}</b></div><div><span><i className="report-payment-dot qris"/>QRIS</span><b>{idr(tosmartPaymentSummary.qris)}</b></div></div><div className="report-channel-list">{nonToscoSales.slice(0, 5).map(row => <div className="report-channel-row" key={`tosmart-${row.sale.invoice}`}><span><b>{row.sale.invoice}</b><small>{new Date(row.sale.date).toLocaleDateString('id-ID')}</small></span><b>{idr(row.nonToscoTotal)}</b></div>)}{!nonToscoSales.length && <p className="report-channel-empty">Belum ada transaksi Tosmart pada periode ini.</p>}</div></article></section><p className="report-channel-note">Invoice campuran muncul di kedua laporan, tetapi omzet dan jumlah unit dibagi berdasarkan item. Ringkasan metode pembayaran menampilkan transaksi Tunai dan QRIS.</p><section className="panel report-rounding-card" data-testid="report-cash-rounding"><div className="p4-panel-heading"><div><h2>Pendapatan pembulatan tunai</h2><p>Akumulasi pembulatan yang disetujui pelanggan pada transaksi tunai · {range.toLocaleLowerCase('id-ID')}</p></div><span className="report-period">{reportSales.filter(sale => (Number(sale.cashRoundingAmount) || 0) > 0).length} transaksi</span></div><div className="report-rounding-content"><div><span>Pendapatan pembulatan</span><b>{idr(reportTotalCashRounding)}</b></div><div><span>Omzet produk (sebelum pembulatan)</span><b>{idr(Math.max(0, reportTotalSales - reportTotalCashRounding))}</b></div><div><span>Total penerimaan</span><b>{idr(reportTotalSales)}</b></div></div></section><div className={`report-grid${canViewPurchasingReports ? "" : " report-grid-sales-only"}`}><section className="panel report-chart"><div className="p4-panel-heading"><div><h2>Tren penjualan</h2><p>{range} · berdasarkan transaksi tersimpan</p></div><span className="report-period">{reportSales.length} transaksi</span></div>{reportSales.length ? <div className="report-bars" role="img" aria-label="Grafik penjualan per hari">{groupSales(reportSales).map(([day, amount]) => <div className="report-bar-column" key={day}><div className="report-bar-track"><i style={{ height: `${Math.max(5, amount / Math.max(...groupSales(reportSales).map(row => row[1])) * 100)}%` }} title={idr(amount)}/></div><small>{day}</small></div>)}</div> : <EmptyState text="Belum ada transaksi pada periode ini. Selesaikan penjualan di POS untuk mulai melihat tren."/>}</section>{canViewPurchasingReports && <section className="panel report-insights"><div className="p4-panel-heading"><div><h2>Ringkasan laba rugi</h2><p>Periode {range.toLocaleLowerCase('id-ID')}</p></div></div><div className="report-line"><span>Omzet produk</span><b>{idr(reportGrossSales)}</b></div><div className="report-line"><span>Diskon penjualan</span><b>− {idr(reportDiscounts)}</b></div><div className="report-line"><span>Retur penjualan</span><b>− {idr(reportReturns)}</b></div><div className="report-line"><span>Pendapatan pembulatan tunai</span><b>{idr(reportTotalCashRounding)}</b></div><div className="report-line report-subtotal"><span>Total pendapatan bersih</span><b>{idr(reportNetRevenue)}</b></div><div className="report-line"><span>HPP produk terjual</span><b>− {idr(reportHpp)}</b></div><div className="report-line report-subtotal"><span>Laba kotor</span><b>{idr(reportGrossProfit)}</b></div><div className="report-line"><span>Beban operasional</span><b>− {idr(reportTotalExpense)}</b></div><div className="report-total"><span>Estimasi laba operasional</span><b>{idr(reportOperatingProfit)}</b></div><div className="report-line"><span>Nilai pesanan pembelian (informasi)</span><b>{idr(reportTotalPurchases)}</b></div><small className="report-disclaimer">Pembelian stok ditampilkan terpisah dan tidak langsung mengurangi laba. HPP dihitung dari snapshot biaya produk saat terjual. Pengeluaran memakai catatan biaya yang sudah tersedia.</small></section>}</div><section className="panel p4-panel"><PanelHeader title="Aktivitas usaha" subtitle={canViewPurchasingReports ? "Rincian penjualan, pembelian pemasok, dan pengeluaran terbaru" : "Rincian transaksi penjualan dan pembulatan tunai"}/><div className="p4-table-wrap"><table className="p4-table"><thead><tr><th>Tanggal</th><th>Jenis</th><th>Nomor / deskripsi</th><th>Status</th><th>{canViewPurchasingReports ? 'Supplier / pelanggan' : 'Pelanggan'}</th><th>Metode</th><th>Nominal</th></tr></thead><tbody>{[...classifiedSales.flatMap(sale => [
      ...(sale.hasTosco ? [{ date: sale.sale.date, kind: 'Penjualan Tosco', label: sale.sale.invoice, status: 'Selesai', party: sale.sale.customer || 'Pelanggan umum', method: sale.sale.payment, amount: sale.toscoTotal }] : []),
      ...(sale.hasNonTosco ? [{ date: sale.sale.date, kind: 'Penjualan Tosmart', label: sale.sale.invoice, status: 'Selesai', party: sale.sale.customer || 'Pelanggan umum', method: sale.sale.payment, amount: sale.nonToscoTotal }] : []),
      ...(Number(sale.sale.cashRoundingAmount) > 0 ? [{ date: sale.sale.date, kind: 'Pendapatan pembulatan', label: sale.sale.invoice, status: 'Selesai', party: sale.sale.customer || 'Pelanggan umum', method: sale.sale.payment, amount: Number(sale.sale.cashRoundingAmount) }] : []),
    ]), ...(canViewPurchasingReports ? reportPurchases.map(purchase => ({ date: purchase.date, kind: 'Pembelian', label: purchase.id, status: purchase.status === 'Received' ? 'Selesai' : purchase.status || 'Pending', party: purchase.supplier || '—', method: '—', amount: purchase.total })) : []), ...(canViewPurchasingReports ? reportExpenses.map(item => ({ date: item.date, kind: 'Pengeluaran', label: item.title, status: '—', party: '—', method: item.method, amount: -item.amount })) : [])].sort((a, b) => b.date.localeCompare(a.date)).map((item, index) => <tr key={`${item.kind}-${item.label}-${index}`}><td>{new Date(item.date).toLocaleDateString('id-ID')}</td><td><span className="p4-badge">{item.kind}</span></td><td><b>{item.label}</b></td><td>{item.status}</td><td>{item.party}</td><td>{item.method}</td><td className={item.amount < 0 ? 'p4-warning' : 'p4-positive'}>{item.kind === 'Pengeluaran' ? '− ' : item.kind.startsWith('Penjualan') ? '+ ' : ''}{idr(Math.abs(item.amount))}</td></tr>)}</tbody></table></div></section></>}

    {notice && <div className="phase-toast" role="status"><Check size={16}/>{notice}</div>}
    {modal && <div className="phase-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setModal(false) }}><form className="phase-modal p4-modal" onSubmit={pathname === '/customers' ? addCustomer : pathname === '/employees' ? addEmployee : addExpense}><div className="phase-modal-head"><div><h2>{pathname === '/customers' ? 'Tambah pelanggan' : pathname === '/employees' ? 'Tambah karyawan' : 'Catat pengeluaran'}</h2><p>{pathname === '/customers' ? 'Tambahkan profil pelanggan baru.' : pathname === '/employees' ? 'Masukkan informasi dan jadwal staf.' : 'Catat biaya operasional toko.'}</p></div><button type="button" aria-label="Tutup" onClick={() => setModal(false)}><X size={18}/></button></div>{pathname === '/customers' && <div className="phase-form-grid"><label>Nama lengkap<input required value={customerForm.name} onChange={event => setCustomerForm({ ...customerForm, name: event.target.value })}/></label><label>Nomor telepon<input required type="tel" value={customerForm.phone} onChange={event => setCustomerForm({ ...customerForm, phone: event.target.value })}/></label><label>Email<input type="email" value={customerForm.email} onChange={event => setCustomerForm({ ...customerForm, email: event.target.value })}/></label><label>Grup pelanggan<select value={customerForm.group} onChange={event => setCustomerForm({ ...customerForm, group: event.target.value })}><option>Retail</option><option>Grosir</option><option>Pelanggan setia</option></select></label></div>}{pathname === '/employees' && <div className="phase-form-grid"><label>Nama lengkap<input required value={employeeForm.name} onChange={event => setEmployeeForm({ ...employeeForm, name: event.target.value })}/></label><label>Email kerja<input required type="email" value={employeeForm.email} onChange={event => setEmployeeForm({ ...employeeForm, email: event.target.value })}/></label><label>Peran<select value={employeeForm.role} onChange={event => setEmployeeForm({ ...employeeForm, role: event.target.value })}><option>Kasir</option><option>Admin</option><option>Manajer</option><option>Staf inventori</option></select></label><label>Jadwal shift<select value={employeeForm.shift} onChange={event => setEmployeeForm({ ...employeeForm, shift: event.target.value })}><option>Pagi · 08.00–16.00</option><option>Siang · 12.00–20.00</option><option>Malam · 16.00–00.00</option></select></label></div>}{pathname === '/finance' && <div className="phase-form-grid"><label>Deskripsi pengeluaran<input required value={expenseForm.title} onChange={event => setExpenseForm({ ...expenseForm, title: event.target.value })} placeholder="Contoh: Tagihan listrik"/></label><label>Nominal (Rp)<input required type="number" min="1" value={expenseForm.amount} onChange={event => setExpenseForm({ ...expenseForm, amount: event.target.value })}/></label><label>Kategori<select value={expenseForm.category} onChange={event => setExpenseForm({ ...expenseForm, category: event.target.value })}><option>Operasional</option><option>Utilitas</option><option>Transportasi</option><option>Perlengkapan</option><option>Lainnya</option></select></label><label>Metode pembayaran<select value={expenseForm.method} onChange={event => setExpenseForm({ ...expenseForm, method: event.target.value })}><option>Tunai</option><option>Transfer bank</option><option>Kartu debit</option></select></label></div>}<div className="phase-modal-actions"><button type="button" onClick={() => setModal(false)}>Batal</button><button type="submit" className="export-button"><Check size={15}/>Simpan</button></div></form></div>}
  </main></div></div>
}

function Kpis({ items }: { items: [string, string, typeof Users][] }) { return <section className="p4-kpis">{items.map(([label, value, Icon]) => <article key={label}><span className="p4-kpi-icon"><Icon size={17}/></span><small>{label}</small><b>{value}</b></article>)}</section> }
function PanelHeader({ title, subtitle, query, setQuery, placeholder }: { title: string; subtitle: string; query?: string; setQuery?: (value: string) => void; placeholder?: string }) { return <div className="p4-panel-heading"><div><h2>{title}</h2><p>{subtitle}</p></div>{setQuery && <label className="p4-search"><Search size={15}/><input aria-label={placeholder} placeholder={placeholder} value={query} onChange={event => setQuery(event.target.value)}/></label>}</div> }
function EmptyState({ text }: { text: string }) { return <div className="p4-empty"><span><Search size={18}/></span><p>{text}</p></div> }
function groupSales(sales: Sale[]): [string, number][] { const grouped = new Map<string, number>(); sales.forEach(sale => { const day = new Date(sale.date).toLocaleDateString('id-ID', { day: '2-digit', month: 'short' }); grouped.set(day, (grouped.get(day) || 0) + sale.total) }); return [...grouped.entries()].slice(-10) }
