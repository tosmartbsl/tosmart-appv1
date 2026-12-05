'use client'

import { useMemo, useState } from 'react'
import { ChevronDown, ChevronUp, Package, ReceiptText, Search } from 'lucide-react'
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

const currency = (value: number) => `Rp ${Math.round(value).toLocaleString('id-ID')}`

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

  const visibleSales = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase('id-ID')
    if (!normalizedQuery) return orderedSales
    return orderedSales.filter(sale => [
      sale.invoice,
      sale.customer,
      sale.customerPhone,
      sale.cashier,
      sale.payment,
      ...(sale.items || []).flatMap(item => [item.name, item.sku]),
    ].some(value => value?.toLocaleLowerCase('id-ID').includes(normalizedQuery)))
  }, [orderedSales, query])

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
            onChange={event => setQuery(event.target.value)}
            data-testid="pos-history-search"
          />
        </label>
        <div className={styles.summary} aria-live="polite">
          <span><b>{activeSales.length}</b> transaksi aktif</span>
          <span>Omzet <b>{currency(totalRevenue)}</b></span>
        </div>
      </div>

      {visibleSales.length ? (
        <div className={styles.list}>
          {visibleSales.map((sale, index) => {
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
