export const PRODUCT_UNIT_STORAGE_KEY = 'tosmart-master-Satuan'

export const DEFAULT_PRODUCT_UNITS = ['Pcs', 'Botol', 'Pack', 'Kg', 'Karung', 'Kotak', 'Tray', 'Sisir', 'Bungkus', 'Slop', 'Dus']

export type ProductPurchaseUnit = {
  name: string
  factor: number
}

export type ProductUnitOption = {
  name: string
  factor: number
}

export function isValidUnitConversionFactor(value: number): boolean {
  return Number.isFinite(value) && value >= 0.001 && Math.abs(value * 1000 - Math.round(value * 1000)) < 1e-7
}

export function getProductUnitOptions(product: { unit: string; purchaseUnits?: ProductPurchaseUnit[] }): ProductUnitOption[] {
  const baseUnit = product.unit.trim() || 'unit'
  const seen = new Set([baseUnit.toLowerCase()])
  const options: ProductUnitOption[] = [{ name: baseUnit, factor: 1 }]

  for (const unit of Array.isArray(product.purchaseUnits) ? product.purchaseUnits : []) {
    if (typeof unit?.name !== 'string') continue
    const name = unit.name.trim()
    const factor = Number(unit.factor)
    const normalizedName = name.toLowerCase()
    if (!name || seen.has(normalizedName) || !isValidUnitConversionFactor(factor)) continue
    seen.add(normalizedName)
    options.push({ name, factor })
  }

  return options
}

export function parseProductUnits(value: string | null): string[] {
  if (!value) return [...DEFAULT_PRODUCT_UNITS]

  try {
    const parsed: unknown = JSON.parse(value)
    if (!Array.isArray(parsed)) return [...DEFAULT_PRODUCT_UNITS]

    const units = Array.from(new Set(parsed
      .filter((unit): unit is string => typeof unit === 'string')
      .map(unit => unit.trim())
      .filter(Boolean)))

    return units.length ? units : [...DEFAULT_PRODUCT_UNITS]
  } catch {
    return [...DEFAULT_PRODUCT_UNITS]
  }
}
