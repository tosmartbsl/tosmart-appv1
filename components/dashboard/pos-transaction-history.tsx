'use client'

import { useMemo, useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, CalendarDays, Check, Package, ReceiptText, Search } from 'lucide-react'
import { TOSCO_CATEGORY } from '@/lib/tosco'
import styles from './pos-transaction-history.module.css'

type Product = { id: string; name: string; sku: string; category: string }
type SaleItem = { id: string; name: string; sku: string; quantity: number; price: number; category?: string; unit?: string }
type Sale = { invoice: string; date: string; total: number; payment: string; cashReceived?: number; change?: number; status?: string; cancelled?: boolean; cancellationReason?: string; hiddenAt?: string | null; customer?: string; customerPhone?: string; cashier?: string; items?: SaleItem[] }

type PosTransactionHistoryProps = {
  sales: Sale[]
  products: Product[]
  canCancel?: boolean
  onCancel?: (invoice: string, reason: string) => Promise<void>
  isSuperAdmin?: boolean
  hiddenSales?: Sale[]
  onHide?: (invoice: string, hidden: boolean) => Promise<void>
}

const PAGE_SIZE = 5
const currency = (value: number) => `Rp ${Math.round(value).toLocaleString('id-ID')}`

function localDateInputValue(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function getPeriodBounds(period: string, selectedDate: string, rangeStart: string, rangeEnd: string) {
  if (period === 'all') return { start: null, end: null }
  const now = new Date()
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const end = new Date(start)
  end.setDate(end.getDate() + 1)

  if (period === 'date' && selectedDate) {
    const selected = new Date(`${selectedDate}T00:00:00`)
    if (!Number.isNaN(selected.getTime())) {
      const next = new Date(selected)
      next.setDate(next.getDate() + 1)
      return { start: selected, end: next }
    }
  }

  if (period === 'week') {
    const weekday = start.getDay()
    start.setDate(start.getDate() - (weekday === 0 ? 6 : weekday - 1))
    end.setTime(start.getTime())
    end.setDate(end.getDate() + 7)
  } else if (period === 'month') {
    start.setDate(1)
    end.setFullYear(start.getFullYear(), start.getMonth() + 1, 1)
  } else if (period === 'year') {
    start.setMonth(0, 1)
    end.setFullYear(start.getFullYear() + 1, 0, 1)
  } else if (period === 'custom') {
    const customStart = rangeStart ? new Date(`${rangeStart}T00:00:00`) : null
    const customEnd = rangeEnd ? new Date(`${rangeEnd}T00:00:00`) : null
    return {
      start: customStart && !Number.isNaN(customStart.getTime()) ? customStart : null,
      end: customEnd && !Number.isNaN(customEnd.getTime()) ? new Date(customEnd.getFullYear(), customEnd.getMonth(), customEnd.getDate() + 1) : null,
    }
  }

  return { start, end }
}

function resolveCategory(item: SaleItem, products: Product[]) {
  if (item.category) return item.category
  if (item.sku.toUpperCase().startsWith('TSC-')) return TOSCO_CATEGORY
  return products.find(product => product.id === item.id)?.category
    ?? products.find(product => product.sku === item.sku)?.category
    ?? products.find(product => product.name === item.name)?.category
    ?? ''
}

function getSaleType(sale: Sale, products: Product[]) {
  const categories = (sale.items || []).map(item => resolveCategory(item, products))
  const hasTosco = categories.includes(TOSCO_CATEGORY)
  const hasNonTosco = categories.some(category => category !== TOSCO_CATEGORY)
  if (hasTosco && hasNonTosco) return 'Tosco + non-Tosco'
  return hasTosco ? 'Tosco' : 'Non-Tosco'
}

function formatDateTime(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })
}

export default function PosTransactionHistory({ sales, products, canCancel = false, onCancel, isSuperAdmin = false, hiddenSales = [], onHide }: PosTransactionHistoryProps) {
  const [query, setQuery] = useState('')
  const [period, setPeriod] = useState('month')
  const [periodMenuOpen, setPeriodMenuOpen] = useState(false)
  const [selectedDate, setSelectedDate] = useState(() => localDateInputValue(new Date()))
  const [rangeStart, setRangeStart] = useState(() => localDateInputValue(new Date()))
  const [rangeEnd, setRangeEnd] = useState(() => localDateInputValue(new Date()))
  const [currentPage, setCurrentPage] = useState(1)
  const [showHidden, setShowHidden] = useState(false)
  const [hidePendingInvoice, setHidePendingInvoice] = useState<string | null>(null)
  const [hideError, setHideError] = useState('')
  const [expandedInvoice, setExpandedInvoice] = useState<string | null>(null)
  const [cancelTarget, setCancelTarget] = useState<Sale | null>(null)
  const [cancelReason, setCancelReason] = useState('Kesalahan input produk')
  const [cancelPending, setCancelPending] = useState(false)
  const [cancelError, setCancelError] = useState('')

  const orderedSales = useMemo(() => [...(showHidden ? hiddenSales : sales)]
    .sort((first, second) => new Date(second.date).getTime() - new Date(first.date).getTime()), [sales, hiddenSales, showHidden])

  const filteredSales = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase('id-ID')
    const { start, end } = getPeriodBounds(period, selectedDate, rangeStart, rangeEnd)

    return orderedSales.filter(sale => {
      const saleDate = new Date(sale.date)
      if (Number.isNaN(saleDate.getTime())) return false
      if (!showHidden && start && saleDate < start) return false
      if (!showHidden && end && saleDate >= end) return false

      if (!normalizedQuery) return true
      return [
        sale.invoice,
        sale.customer,
        sale.customerPhone,
        sale.cashier,
        sale.payment,
        ...(sale.items || []).flatMap(item => [item.name, item.sku]),
      ].some(value => value?.toLocaleLowerCase('id-ID').includes(normalizedQuery))
    })
  }, [orderedSales, query, period, selectedDate, rangeStart, rangeEnd, showHidden])

  const pageCount = Math.max(1, Math.ceil(filteredSales.length / PAGE_SIZE))
  const safePage = Math.min(currentPage, pageCount)
  const paginatedSales = filteredSales.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)
  const successfulFilteredSales = filteredSales.filter(sale => !sale.cancelled)
  const filteredRevenue = successfulFilteredSales.reduce((sum, sale) => sum + sale.total, 0)
  const activeSales = sales.filter(sale => !sale.cancelled)
  const totalRevenue = activeSales.reduce((sum, sale) => sum + sale.total, 0)

  return (
    <section className={styles.section} aria-labelledby="pos-history-title" data-testid="pos-transaction-history">
      <header className={styles.header}>
        <div className={styles.headingGroup}>
          <span className={styles.headingIcon} aria-hidden="true"><ReceiptText /></span>
          <div>
            <h2 id="pos-history-title">{showHidden ? 'Riwayat transaksi tersembunyi' : 'Riwayat transaksi Kasir POS'}</h2>
            <p>{showHidden ? 'Hanya Super Admin yang dapat melihat dan memulihkan transaksi tersembunyi.' : 'Semua penjualan POS tercatat di sini, termasuk transaksi Tosco, non-Tosco, dan campuran.'}</p>
          </div>
        </div>
        {isSuperAdmin && <div className={styles.historyTabs} role="group" aria-label="Jenis riwayat transaksi">
          <button type="button" aria-pressed={!showHidden} className={!showHidden ? styles.activeHistoryTab : ''} onClick={() => { setShowHidden(false); setQuery('') }}>Riwayat aktif ({sales.length})</button>
          <button type="button" aria-pressed={showHidden} className={showHidden ? styles.activeHistoryTab : ''} onClick={() => { setShowHidden(true); setQuery('') }}>Riwayat tersembunyi ({hiddenSales.length})</button>
        </div>}
      </header>

      <div className={styles.toolbar}>
        <label className={styles.search}>
          <Search aria-hidden="true" />
          <span className="sr-only">Cari riwayat transaksi</span>
          <input
            aria-label="Cari invoice, pelanggan, atau produk"
            placeholder="Cari invoice, pelanggan, atau produk…"
            value={query}
            onChange={event => { setQuery(event.target.value); setCurrentPage(1) }}
            data-testid="pos-history-search"
          />
        </label>
        {showHidden ? (
          <div className={styles.summary} aria-live="polite">
            <span><b>{hiddenSales.length}</b> transaksi tersembunyi</span>
            <span>Omzet aktif <b>{currency(totalRevenue)}</b></span>
          </div>
        ) : (
          <div className={styles.summaryStats} aria-live="polite">
            <div className={styles.transactionCountCard}>
              <span className={styles.statLabel}>Transaksi berhasil</span>
              <strong>{successfulFilteredSales.length}</strong>
              <span className={styles.statHint}>Tidak termasuk transaksi batal</span>
            </div>
            <div className={styles.revenueCard}>
              <span className={styles.revenueIcon} aria-hidden="true"><ReceiptText /></span>
              <div className={styles.revenueContent}>
                <span className={styles.revenueLabel}>Total penjualan</span>
                <strong>{currency(filteredRevenue)}</strong>
                <span className={styles.revenueHint}>Transaksi berhasil</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {!showHidden && (
        <div className={styles.periodToolbar} aria-label="Filter periode riwayat transaksi">
          <div className={styles.periodSelect}>
            <span className={styles.periodLabel}>Periode transaksi</span>
            <div className={styles.periodDropdown}>
              <button
                type="button"
                className={styles.periodTrigger}
                aria-haspopup="listbox"
                aria-expanded={periodMenuOpen}
                aria-label="Pilih periode riwayat transaksi"
                onClick={() => setPeriodMenuOpen(open => !open)}
              >
                <CalendarDays aria-hidden="true" />
                <span>{[
                  ['today', 'Hari ini'],
                  ['date', 'Pilih tanggal'],
                  ['week', 'Minggu ini'],
                  ['month', 'Bulan ini'],
                  ['year', 'Tahun ini'],
                  ['custom', 'Rentang tanggal'],
                  ['all', 'Semua tanggal'],
                ].find(([value]) => value === period)?.[1]}</span>
                <ChevronDown className={periodMenuOpen ? styles.periodChevronOpen : ''} aria-hidden="true" />
              </button>
              {periodMenuOpen && (
                <div className={styles.periodMenu} role="listbox" aria-label="Pilihan periode">
                  {[
                    ['today', 'Hari ini', 'Transaksi pada hari berjalan'],
                    ['date', 'Pilih tanggal', 'Lihat satu tanggal tertentu'],
                    ['week', 'Minggu ini', 'Senin sampai Minggu'],
                    ['month', 'Bulan ini', 'Seluruh transaksi bulan berjalan'],
                    ['year', 'Tahun ini', 'Seluruh transaksi tahun berjalan'],
                    ['custom', 'Rentang tanggal', 'Tentukan tanggal mulai dan akhir'],
                    ['all', 'Semua tanggal', 'Tanpa batasan periode'],
                  ].map(([value, label, description]) => (
                    <button
                      type="button"
                      role="option"
                      aria-selected={period === value}
                      className={period === value ? styles.periodOptionActive : styles.periodOption}
                      key={value}
                      onClick={() => { setPeriod(value); setCurrentPage(1); setPeriodMenuOpen(false) }}
                    >
                      <span className={styles.periodOptionText}>
                        <strong>{label}</strong>
                        <small>{description}</small>
                      </span>
                      {period === value && <Check aria-hidden="true" />}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
          {period === 'date' && (
            <label className={styles.dateField}>
              <span>Tanggal</span>
              <input type="date" value={selectedDate} onChange={event => { setSelectedDate(event.target.value); setCurrentPage(1) }} />
            </label>
          )}
          {period === 'custom' && (
            <div className={styles.dateRange}>
              <label className={styles.dateField}>
                <span>Dari</span>
                <input type="date" value={rangeStart} max={rangeEnd || undefined} onChange={event => { setRangeStart(event.target.value); setCurrentPage(1) }} />
              </label>
              <label className={styles.dateField}>
                <span>Sampai</span>
                <input type="date" value={rangeEnd} min={rangeStart || undefined} onChange={event => { setRangeEnd(event.target.value); setCurrentPage(1) }} />
              </label>
            </div>
          )}
        </div>
      )}

      {filteredSales.length ? (
        <div className={styles.list}>
          {paginatedSales.map((sale, index) => {
            const expanded = expandedInvoice === sale.invoice
            const detailsId = `pos-history-details-${index}`
            const itemSubtotal = (sale.items || []).reduce((sum, item) => sum + item.price * item.quantity, 0)
            const saleType = getSaleType(sale, products)

            return (
              <article className={styles.transaction} key={`${sale.invoice}-${sale.date}`} data-testid={`pos-history-row-${sale.invoice}`}>
                <button
                  type="button"
                  className={styles.transactionSummary}
                  aria-expanded={expanded}
                  aria-controls={expanded ? detailsId : undefined}
                  aria-label={`${expanded ? 'Tutup' : 'Lihat'} rincian transaksi ${sale.invoice}`}
                  onClick={() => setExpandedInvoice(current => current === sale.invoice ? null : sale.invoice)}
                >
                  <span className={styles.summaryCell}>
                    <small>No. transaksi</small>
                    <strong>{sale.invoice}</strong>
                    <span className={styles.saleType}>{saleType}</span>
                    {sale.cancelled && <span className={styles.cancelledBadge}>Dibatalkan</span>}
                  </span>
                  <span className={styles.summaryCell}>
                    <small>Waktu</small>
                    <strong>{formatDateTime(sale.date)}</strong>
                  </span>
                  <span className={styles.summaryCell}>
                    <small>Pelanggan</small>
                    <strong>{sale.customer || 'Pelanggan umum'}</strong>
                  </span>
                  <span className={styles.summaryCell}>
                    <small>Pembayaran</small>
                    <strong>{sale.payment}</strong>
                  </span>
                  <span className={`${styles.summaryCell} ${styles.totalCell}`}>
                    <small>Total</small>
                    <strong>{currency(sale.total)}</strong>
                  </span>
                  <span className={styles.expandIcon} aria-hidden="true">
                    {expanded ? <ChevronUp /> : <ChevronDown />}
                  </span>
                </button>

                {expanded && (
                  <div className={styles.details} id={detailsId} data-testid={`pos-history-details-${sale.invoice}`}>
                    <dl className={styles.metadata}>
                      <div><dt>Status</dt><dd>{sale.status || 'Selesai'}</dd></div>
                      {sale.cancellationReason && <div><dt>Alasan pembatalan</dt><dd>{sale.cancellationReason}</dd></div>}
                      <div><dt>Kasir</dt><dd>{sale.cashier || 'Kasir Tosmart'}</dd></div>
                      {sale.customerPhone && <div><dt>WhatsApp</dt><dd>{sale.customerPhone}</dd></div>}
                      {sale.payment === 'Tunai' && (
                        <>
                          <div><dt>Tunai diterima</dt><dd>{sale.cashReceived === undefined ? 'Belum tercatat' : currency(sale.cashReceived)}</dd></div>
                          <div><dt>Kembalian</dt><dd>{sale.change === undefined ? 'Belum tercatat' : currency(sale.change)}</dd></div>
                        </>
                      )}
                    </dl>

                    <div className={styles.items}>
                      <div className={styles.itemsHeading}><Package aria-hidden="true" /><strong>Rincian item</strong></div>
                      {(sale.items || []).map((item, itemIndex) => (
                        <div className={styles.item} key={`${item.id}-${item.sku}-${itemIndex}`}>
                          <span className={styles.itemDescription}>
                            <strong>{item.name}</strong>
                            <small>{item.sku} · {item.quantity} {item.unit || 'unit'} × {currency(item.price)}</small>
                          </span>
                          <strong>{currency(item.price * item.quantity)}</strong>
                        </div>
                      ))}
                      <div className={styles.itemSubtotal}><span>Subtotal item</span><strong>{currency(itemSubtotal)}</strong></div>
                      <div className={styles.grandTotal}><span>Total transaksi</span><strong>{currency(sale.total)}</strong></div>
                      {showHidden ? (
                        <p className={styles.cancelNotice}>Transaksi ini disembunyikan dari riwayat kasir. Data transaksi tetap tersimpan.</p>
                      ) : sale.cancelled ? (
                        <p className={styles.cancelNotice}>Transaksi ini dibatalkan dan tidak masuk ke omzet laporan.</p>
                      ) : canCancel && onCancel ? (
                        <button
                          type="button"
                          className={styles.cancelButton}
                          data-testid={`pos-cancel-${sale.invoice}`}
                          onClick={() => { setCancelTarget(sale); setCancelReason('Kesalahan input produk'); setCancelError('') }}
                        >
                          Batalkan transaksi
                        </button>
                      ) : null}
                      {hideError && <p className={styles.cancelError} role="alert">{hideError}</p>}
                      {isSuperAdmin && onHide && <button
                        type="button"
                        className={styles.hideButton}
                        disabled={hidePendingInvoice === sale.invoice}
                        data-testid={showHidden ? `pos-restore-${sale.invoice}` : `pos-hide-${sale.invoice}`}
                        onClick={async () => {
                          const action = showHidden ? 'memulihkan' : 'menyembunyikan'
                          if (!window.confirm(`Yakin ${action} transaksi ${sale.invoice}?`)) return
                          setHidePendingInvoice(sale.invoice)
                          setHideError('')
                          try { await onHide(sale.invoice, !showHidden) }
                          catch (error) { setHideError(error instanceof Error ? error.message : 'Riwayat transaksi gagal diperbarui.') }
                          finally { setHidePendingInvoice(null) }
                        }}
                      >{hidePendingInvoice === sale.invoice ? 'Memproses…' : showHidden ? 'Pulihkan ke riwayat aktif' : 'Hide dari riwayat'}</button>}
                    </div>
                  </div>
                )}
              </article>
            )
          })}
        </div>
      ) : (
        <div className={styles.empty} data-testid="pos-history-empty">
          <span className={styles.emptyIcon} aria-hidden="true"><ReceiptText /></span>
          <strong>{query ? 'Transaksi tidak ditemukan' : 'Belum ada transaksi penjualan'}</strong>
          <p>{query ? 'Coba kata kunci lain atau kosongkan pencarian.' : 'Transaksi yang berhasil dibayar melalui Kasir POS akan muncul di sini.'}</p>
          {query && <button type="button" onClick={() => setQuery('')}>Hapus pencarian</button>}
        </div>
      )}

      {filteredSales.length > PAGE_SIZE && (
        <nav className={styles.pagination} aria-label="Halaman riwayat transaksi">
          <span className={styles.pageInfo}>
            Menampilkan {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, filteredSales.length)} dari {filteredSales.length} transaksi
          </span>
          <div className={styles.pageControls}>
            <button type="button" onClick={() => { setCurrentPage(page => Math.max(1, page - 1)); setExpandedInvoice(null) }} disabled={safePage === 1} aria-label="Halaman sebelumnya">
              <ChevronLeft aria-hidden="true" /> Sebelumnya
            </button>
            <span>Halaman <b>{safePage}</b> dari <b>{pageCount}</b></span>
            <button type="button" onClick={() => { setCurrentPage(page => Math.min(pageCount, page + 1)); setExpandedInvoice(null) }} disabled={safePage === pageCount} aria-label="Halaman berikutnya">
              Selanjutnya <ChevronRight aria-hidden="true" />
            </button>
          </div>
        </nav>
      )}

      {cancelTarget && onCancel && (
        <div
          className={styles.cancelBackdrop}
          onMouseDown={event => {
            if (event.target === event.currentTarget && !cancelPending) setCancelTarget(null)
          }}
        >
          <form
            className={styles.cancelDialog}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="pos-cancel-title"
            aria-describedby="pos-cancel-description"
            data-testid="pos-cancel-dialog"
            onSubmit={async event => {
              event.preventDefault()
              if (cancelPending || !cancelTarget) return
              const reason = cancelReason.trim()
              if (reason.length < 3) {
                setCancelError('Masukkan alasan pembatalan minimal 3 karakter.')
                return
              }
              setCancelPending(true)
              setCancelError('')
              try {
                await onCancel(cancelTarget.invoice, reason)
                setCancelTarget(null)
                setCancelReason('Kesalahan input produk')
              } catch (error) {
                setCancelError(error instanceof Error ? error.message : 'Transaksi gagal dibatalkan.')
              } finally {
                setCancelPending(false)
              }
            }}
            onKeyDown={event => {
              if (event.key === 'Escape' && !cancelPending) setCancelTarget(null)
            }}
          >
            <h3 id="pos-cancel-title">Batalkan transaksi?</h3>
            <p id="pos-cancel-description">
              {cancelTarget.invoice} akan dikeluarkan dari laporan dan stok barang akan dipulihkan. Pembayaran melalui kartu/QRIS tidak otomatis dikembalikan.
            </p>
            <label htmlFor="pos-cancel-reason">Alasan pembatalan</label>
            <textarea
              id="pos-cancel-reason"
              required
              minLength={3}
              maxLength={500}
              value={cancelReason}
              onChange={event => setCancelReason(event.target.value)}
              autoFocus
            />
            {cancelError && <p className={styles.cancelError} role="alert">{cancelError}</p>}
            <div className={styles.cancelActions}>
              <button type="button" disabled={cancelPending} onClick={() => setCancelTarget(null)}>Kembali</button>
              <button type="submit" disabled={cancelPending || cancelReason.trim().length < 3}>
                {cancelPending ? 'Membatalkan…' : 'Konfirmasi pembatalan'}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  )
}
