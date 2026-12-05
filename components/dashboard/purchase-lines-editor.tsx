'use client'

import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { getProductUnitOptions, type ProductPurchaseUnit } from '@/lib/product-units'

export type PurchaseLineDraft = {
  productId: string
  quantity: string
  purchaseUnit: string
  conversionFactor: string
  purchasePrice: string
  sellingPrice: string
}

type ProductOption = {
  id: string
  name: string
  sku: string
  cost: number
  stock: number
  unit: string
  purchaseUnits?: ProductPurchaseUnit[]
}

type PurchaseLinesEditorProps = {
  products: ProductOption[]
  lines: PurchaseLineDraft[]
  onChangeLine: (index: number, field: keyof PurchaseLineDraft, value: string) => void
  onAddLine: () => void
  onRemoveLine: (index: number) => void
}

export default function PurchaseLinesEditor({ products, lines, onChangeLine, onAddLine, onRemoveLine }: PurchaseLinesEditorProps) {
  const [productSearch, setProductSearch] = useState<Record<string, string>>({})

  return (
    <section className="purchase-lines full-field" aria-labelledby="purchase-lines-title">
      <div className="purchase-lines-heading">
        <div>
          <h3 id="purchase-lines-title">Produk dalam pesanan</h3>
          <p>Pilih kemasan yang sudah diatur pada data produk. Harga beli per kemasan; stok dan HPP memakai satuan dasar.</p>
        </div>
        <button className="purchase-add-line" type="button" onClick={onAddLine} disabled={lines.length >= products.length}>
          <Plus aria-hidden="true" /> Tambah produk
        </button>
      </div>
      {lines.map((line, index) => {
        const product = products.find((item) => item.id === line.productId)
        const unitOptions = product ? getProductUnitOptions(product) : []
        const availableProducts = products.filter((item) => item.id === line.productId || !lines.some((other, otherIndex) => otherIndex !== index && other.productId === item.id))
        const searchTerm = (productSearch[line.productId] || '').trim().toLocaleLowerCase('id-ID')
        const matchingProducts = availableProducts.filter((item) => `${item.name} ${item.sku}`.toLocaleLowerCase('id-ID').includes(searchTerm))
        return (
          <fieldset className="purchase-line-card" key={`${line.productId}-${index}`}>
            <legend className="sr-only">Item pesanan {index + 1}</legend>
            <div className="purchase-line-heading">
              <b>Item {index + 1}</b>
              <button className="purchase-remove-line" type="button" onClick={() => onRemoveLine(index)} disabled={lines.length === 1} aria-label={`Hapus item ${index + 1}`}>
                <Trash2 aria-hidden="true" />
              </button>
            </div>
            <div className="purchase-line-fields">
              <div className="purchase-line-product purchase-product-picker">
                <label htmlFor={`purchase-product-search-${index}`}>Cari nama produk</label>
                <input id={`purchase-product-search-${index}`} type="search" autoComplete="off" placeholder="Contoh: Botol Sosro, Esse Double Change…" value={productSearch[index] || ''} onChange={(event) => setProductSearch((current) => ({ ...current, [line.productId]: event.target.value }))} />
                <label htmlFor={`purchase-product-select-${index}`}>Pilih produk</label>
                <select id={`purchase-product-select-${index}`} required value={line.productId} onChange={(event) => { onChangeLine(index, 'productId', event.target.value); setProductSearch((current) => ({ ...current, [line.productId]: '' })) }}>
                  {matchingProducts.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.sku} · stok {item.stock.toLocaleString('id-ID')} {item.unit}</option>)}
                  {!matchingProducts.length && <option value={line.productId}>{product?.name || 'Produk saat ini'}</option>}
                </select>
                {searchTerm && <small>{matchingProducts.length ? `${matchingProducts.length} produk cocok dengan pencarian.` : 'Tidak ada produk yang cocok. Coba nama atau SKU lain.'}</small>}
              </div>
              <label>Jumlah dipesan
                <input type="number" min="0.001" step="0.001" required value={line.quantity} onChange={(event) => onChangeLine(index, 'quantity', event.target.value)} />
              </label>
              <label>Satuan beli
                <select required value={line.purchaseUnit} onChange={(event) => onChangeLine(index, 'purchaseUnit', event.target.value)}>
                  {unitOptions.map((unit) => <option key={unit.name} value={unit.name}>{unit.name}</option>)}
                </select>
              </label>
              <label>Isi per {line.purchaseUnit || 'satuan'}
                <input type="number" readOnly aria-label={`Isi per ${line.purchaseUnit || 'satuan'} untuk ${product?.name || `item ${index + 1}`}`} value={line.conversionFactor} />
                <small>{product ? `1 ${line.purchaseUnit} = ${line.conversionFactor} ${product.unit} · diatur di data produk` : 'Pilih produk terlebih dahulu'}</small>
              </label>
              <label>Harga beli / {line.purchaseUnit || 'satuan'} (Rp)
                <input type="number" min="1" step="1" required aria-label={`Harga beli per ${line.purchaseUnit || 'satuan'} untuk ${product?.name || `item ${index + 1}`}`} value={line.purchasePrice} onChange={(event) => onChangeLine(index, 'purchasePrice', event.target.value)} />
              </label>
              <label>Harga jual / {line.purchaseUnit || 'kemasan'} (opsional)
                <input type="number" min="1" step="1" aria-label={`Harga jual per ${line.purchaseUnit || 'kemasan'} untuk ${product?.name || `item ${index + 1}`}`} value={line.sellingPrice} placeholder="Kosongkan untuk tetap" onChange={(event) => onChangeLine(index, 'sellingPrice', event.target.value)} />
                <small>{product ? `Saat diterima, harga ini dikonversi menjadi harga per ${product.unit} untuk POS.` : 'Pilih produk terlebih dahulu'}</small>
              </label>
            </div>
            {product && line.conversionFactor && Number(line.conversionFactor) > 0 && line.purchasePrice && Number(line.purchasePrice) > 0 && (
              <p className="purchase-line-hint"><b>{line.quantity || '0'} {line.purchaseUnit}</b> = {(Number(line.quantity) * Number(line.conversionFactor)).toLocaleString('id-ID', { maximumFractionDigits: 3 })} {product.unit} · HPP masuk sekitar Rp {Math.round(Number(line.purchasePrice) / Number(line.conversionFactor)).toLocaleString('id-ID')} / {product.unit} · subtotal Rp {Math.round(Number(line.quantity) * Number(line.purchasePrice)).toLocaleString('id-ID')}{line.sellingPrice && Number(line.sellingPrice) > 0 ? ` · harga kasir Rp ${Math.round(Number(line.sellingPrice) / Number(line.conversionFactor)).toLocaleString('id-ID')} / ${product.unit}` : ''}</p>
            )}
          </fieldset>
        )
      })}
    </section>
  )
}
