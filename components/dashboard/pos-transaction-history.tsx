'use client'

import { Fragment, useMemo, useState } from 'react'
import Link from 'next/link'
import { ChevronDown, ChevronUp, Package, ReceiptText, Search } from 'lucide-react'
import { TOSCO_CATEGORY } from '@/lib/tosco'
import styles from './pos-transaction-history.module.css'

type Product = { id: number; name: string; sku: string; category: string }
type SaleItem = { id: number; name: string; sku: string; quantity: number; price: number; category?: string; unit?: string }
type Sale = { invoice: string; date: string; total: number; payment: string; cashReceived?: number; change?: number; status?: string; customer?: string; customerPhone?: string; cashier?: string; items?: SaleItem[] }

type PosTransactionHistoryProps = {
  sales: Sale[]
  products: Product[]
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

function formatDateTime(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })
}

export default function PosTransactionHistory({ sales, products }: PosTransactionHistoryProps) {
  const [query, setQuery] = useState('')
  const [expandedInvoice, setExpandedInvoice] = useState<string | null>(null)

  const nonToscoSales = useMemo(() => sales
    .filter(sale => sale.items?.length && !sale.items.some(item => resolveCategory(item, products) === TOSCO_CATEGORY))
    .sort((first, second) => new Date(second.date).getTime() - new Date(first.date).getTime()), [sales, products])

  const visibleSales = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase('id-ID')
    if (!normalizedQuery) return nonToscoSales
    return nonToscoSales.filter(sale => [
      sale.invoice,
      sale.customer,
      sale.customerPhone,
      sale.cashier,
      sale.payment,
      ...(sale.items || []).flatMap(item => [item.name, item.sku]),
    ].some(value => value?.toLocaleLowerCase('id-ID').includes(normalizedQuery)))
  }, [nonToscoSales, query])

  const totalRevenue = nonToscoSales.reduce((sum, sale) => sum + sale.total, 0)

  return (
    <section className={styles.section} aria-labelledby="pos-history-title" data-testid="pos-transaction-history">
      <header className={styles.header}>
        <div className={styles.headingGroup}>
          <span className={styles.headingIcon} aria-hidden="true"><ReceiptText /></span>
          <div>
            <h2 id="pos-history-title">Riwayat transaksi non-Tosco</h2>
            <p>Rincian transaksi produk toko. Transaksi yang memuat menu Tosco tetap tercatat di Daftar Pesanan.</p>
          </div>
        </div>
        <Link href="/sales" className={styles.allSalesLink}>Semua penjualan</Link>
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
          <span><b>{nonToscoSales.length}</b> transaksi</span>
          <span>Omzet <b>{currency(totalRevenue)}</b></span>
        </div>
      </div>

      {visibleSales.length ? (
        <div className={styles.list}>
          {visibleSales.map((sale, index) => {
            const expanded = expandedInvoice === sale.invoice
            const detailsId = `pos-history-details-${index}`
            const itemSubtotal = (sale.items || []).reduce((sum, item) => sum + item.price * item.quantity, 0)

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
          <strong>{query ? 'Transaksi tidak ditemukan' : 'Belum ada transaksi non-Tosco'}</strong>
          <p>{query ? 'Coba kata kunci lain atau kosongkan pencarian.' : 'Transaksi yang hanya berisi produk selain menu Tosco akan muncul di sini setelah pembayaran berhasil.'}</p>
          {query && <button type="button" onClick={() => setQuery('')}>Hapus pencarian</button>}
        </div>
      )}
    </section>
  )
}
