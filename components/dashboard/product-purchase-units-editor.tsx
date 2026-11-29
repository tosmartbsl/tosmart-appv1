'use client'

import { Plus, Trash2 } from 'lucide-react'

export type PurchaseUnitDraft = {
  name: string
  factor: string
}

type ProductPurchaseUnitsEditorProps = {
  stockUnit: string
  units: PurchaseUnitDraft[]
  onChange: (units: PurchaseUnitDraft[]) => void
}

export default function ProductPurchaseUnitsEditor({ stockUnit, units, onChange }: ProductPurchaseUnitsEditorProps) {
  const updateUnit = (index: number, field: keyof PurchaseUnitDraft, value: string) => {
    onChange(units.map((unit, unitIndex) => unitIndex === index ? { ...unit, [field]: value } : unit))
  }

  return (
    <div className="product-unit-conversions">
      {units.map((unit, index) => (
        <div className="product-unit-conversion-row" key={index}>
          <label>
            Satuan kemasan
            <input
              maxLength={32}
              required
              aria-label={`Nama satuan pembelian ${index + 1}`}
              placeholder="Contoh: Slop"
              value={unit.name}
              onChange={(event) => updateUnit(index, 'name', event.target.value)}
            />
          </label>
          <label>
            Isi per kemasan
            <input
              type="number"
              min="0.001"
              step="0.001"
              required
              aria-label={`Isi satuan pembelian ${index + 1} dalam ${stockUnit}`}
              value={unit.factor}
              onChange={(event) => updateUnit(index, 'factor', event.target.value)}
            />
          </label>
          <button
            className="product-unit-remove"
            type="button"
            aria-label={`Hapus satuan kemasan ${index + 1}`}
            onClick={() => onChange(units.filter((_, unitIndex) => unitIndex !== index))}
          >
            <Trash2 aria-hidden="true" />
          </button>
          <p className="product-unit-conversion-preview" aria-live="polite">
            1 {unit.name.trim() || 'kemasan'} = {unit.factor || '0'} {stockUnit}
          </p>
        </div>
      ))}
      <button
        className="product-unit-add"
        type="button"
        onClick={() => onChange([...units, { name: '', factor: '' }])}
      >
        <Plus aria-hidden="true" /> Tambah satuan pembelian
      </button>
      <small className="product-unit-editor-help">
        Contoh: 1 slop = 10 bungkus. Stok dan harga jual tetap menggunakan satuan dasar.
      </small>
    </div>
  )
}
