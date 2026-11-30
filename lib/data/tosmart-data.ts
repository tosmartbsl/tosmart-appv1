import { createClient } from '@/lib/supabase/client'

export type PurchaseUnitRecord = { id?: number; name: string; factor: number }
export type CatalogProduct = {
  id: number
  categoryId: number
  name: string
  sku: string
  category: string
  price: number
  cost: number
  stock: number
  min: number
  status: boolean
  color: string
  unit: string
  purchaseUnits: PurchaseUnitRecord[]
}
export type SaleItemRecord = { id: number; name: string; sku: string; quantity: number; price: number; category: string; unit: string }
export type SaleRecord = {
  id: number
  invoice: string
  date: string
  total: number
  payment: string
  cashReceived?: number
  change?: number
  status: string
  orderStatus?: 'waiting' | 'ready' | 'completed'
  customer: string
  customerPhone: string
  cashier: string
  hasToscoItems: boolean
  items: SaleItemRecord[]
}
export type PurchaseItemRecord = {
  productId: number
  name: string
  sku: string
  quantity: number
  received: number
  price: number
  purchaseUnit: string
  stockUnit: string
  conversionFactor: number
  sellingPrice?: number
  sellingPriceUnit?: 'purchase' | 'stock'
}
export type PurchaseRecord = {
  id: string
  supplier: string
  date: string
  total: number
  note?: string
  status: 'Draft' | 'Pending' | 'Approved' | 'Ordered' | 'Partially Received' | 'Received' | 'Cancelled'
  items: PurchaseItemRecord[]
}
export type InventoryMovementRecord = {
  id: string
  date: string
  product: string
  sku: string
  kind: string
  quantity: number
  reason: string
  warehouse: string
}
export type CustomerRecord = { id: string; name: string; email: string; phone: string; group: string; points: number; purchases: number; credit: number; active: boolean }
export type EmployeeRecord = { id: string; name: string; email: string; role: string; shift: string; active: boolean }
export type ExpenseRecord = { id: string; title: string; category: string; amount: number; date: string; method: string }
export type CashRegisterRecord = { id: number; openingCash: number; closingCash: number | null; openedAt: string; closedAt: string | null }

export async function fetchCatalogData() {
  const supabase = createClient()
  const [productResult, categoryResult, unitResult, barcodeResult] = await Promise.all([
    supabase.from('products').select('id, name, sku, category_id, price, cost, stock, min_stock, active, color, unit, categories(name), product_purchase_units(id, name, factor)').order('id'),
    supabase.from('categories').select('id, name').order('name'),
    supabase.from('product_units').select('name').order('name'),
    supabase.from('catalog_barcodes').select('id, value').order('value'),
  ])
  const error = productResult.error || categoryResult.error || unitResult.error || barcodeResult.error
  if (error) throw error

  type ProductRow = {
    id: number; name: string; sku: string; category_id: number; price: number; cost: number; stock: number
    min_stock: number; active: boolean; color: string; unit: string
    categories: { name: string } | null
    product_purchase_units: PurchaseUnitRecord[] | null
  }
  const products = (productResult.data as ProductRow[]).map(product => ({
    id: Number(product.id),
    categoryId: Number(product.category_id),
    name: product.name,
    sku: product.sku,
    category: product.categories?.name || '',
    price: Number(product.price),
    cost: Number(product.cost),
    stock: Number(product.stock),
    min: Number(product.min_stock),
    status: product.active,
    color: product.color,
    unit: product.unit,
    purchaseUnits: (product.product_purchase_units || []).map(unit => ({ id: unit.id, name: unit.name, factor: Number(unit.factor) })),
  }))

  return {
    products,
    categories: (categoryResult.data || []).map(category => category.name),
    categoryRows: (categoryResult.data || []).map(category => ({ id: Number(category.id), name: category.name })),
    units: (unitResult.data || []).map(unit => unit.name),
    barcodes: (barcodeResult.data || []).map(barcode => ({ id: Number(barcode.id), value: barcode.value })),
  }
}

export async function fetchSales(): Promise<SaleRecord[]> {
  const { data, error } = await createClient()
    .from('sales')
    .select('id, invoice, cashier_name, customer_name, customer_phone, payment, total, cash_received, change, status, order_status, has_tosco_items, created_at, sale_items(id, product_id, product_name, sku, category_name, unit, quantity, unit_price)')
    .order('created_at', { ascending: false })
  if (error) throw error

  type SaleRow = {
    id: number; invoice: string; cashier_name: string; customer_name: string; customer_phone: string
    payment: string; total: number; cash_received: number | null; change: number | null; status: string
    order_status: 'waiting' | 'ready' | 'completed' | null; has_tosco_items: boolean; created_at: string
    sale_items: { id: number; product_id: number | null; product_name: string; sku: string; category_name: string; unit: string; quantity: number; unit_price: number }[] | null
  }
  return ((data || []) as SaleRow[]).map(sale => ({
    id: Number(sale.id),
    invoice: sale.invoice,
    date: sale.created_at,
    total: Number(sale.total),
    payment: sale.payment,
    cashReceived: sale.cash_received == null ? undefined : Number(sale.cash_received),
    change: sale.change == null ? undefined : Number(sale.change),
    status: sale.status,
    orderStatus: sale.order_status || undefined,
    customer: sale.customer_name,
    customerPhone: sale.customer_phone,
    cashier: sale.cashier_name,
    hasToscoItems: sale.has_tosco_items,
    items: (sale.sale_items || []).map(item => ({
      id: Number(item.product_id ?? item.id),
      name: item.product_name,
      sku: item.sku,
      quantity: Number(item.quantity),
      price: Number(item.unit_price),
      category: item.category_name,
      unit: item.unit,
    })),
  }))
}

export async function fetchPurchases(): Promise<PurchaseRecord[]> {
  const { data, error } = await createClient()
    .from('purchases')
    .select('id, supplier, note, status, total, created_at, purchase_items(product_id, product_name, sku, quantity, received, purchase_unit, stock_unit, conversion_factor, purchase_price, selling_price, selling_price_unit)')
    .order('created_at', { ascending: false })
  if (error) throw error

  type PurchaseRow = {
    id: string; supplier: string; note: string | null; status: PurchaseRecord['status']; total: number; created_at: string
    purchase_items: { product_id: number; product_name: string; sku: string; quantity: number; received: number; purchase_unit: string; stock_unit: string; conversion_factor: number; purchase_price: number; selling_price: number | null; selling_price_unit: 'purchase' | 'stock' | null }[] | null
  }
  return ((data || []) as PurchaseRow[]).map(purchase => ({
    id: purchase.id,
    supplier: purchase.supplier,
    date: purchase.created_at,
    total: Number(purchase.total),
    note: purchase.note || undefined,
    status: purchase.status,
    items: (purchase.purchase_items || []).map(item => ({
      productId: Number(item.product_id),
      name: item.product_name,
      sku: item.sku,
      quantity: Number(item.quantity),
      received: Number(item.received),
      price: Number(item.purchase_price),
      purchaseUnit: item.purchase_unit,
      stockUnit: item.stock_unit,
      conversionFactor: Number(item.conversion_factor),
      sellingPrice: item.selling_price == null ? undefined : Number(item.selling_price),
      sellingPriceUnit: item.selling_price_unit || undefined,
    })),
  }))
}

export async function fetchInventoryMovements(): Promise<InventoryMovementRecord[]> {
  const { data, error } = await createClient()
    .from('inventory_movements')
    .select('id, product_name, sku, kind, quantity, reason, warehouse, created_at')
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data || []).map(movement => ({
    id: String(movement.id),
    date: movement.created_at,
    product: movement.product_name,
    sku: movement.sku,
    kind: movement.kind,
    quantity: Number(movement.quantity),
    reason: movement.reason,
    warehouse: movement.warehouse,
  }))
}

export async function fetchCustomers(): Promise<CustomerRecord[]> {
  const { data, error } = await createClient()
    .from('customers')
    .select('id, name, email, phone, customer_group, points, purchases_total, credit, active')
    .order('name')
  if (error) throw error
  return (data || []).map(customer => ({
    id: String(customer.id), name: customer.name, email: customer.email, phone: customer.phone,
    group: customer.customer_group, points: Number(customer.points), purchases: Number(customer.purchases_total),
    credit: Number(customer.credit), active: customer.active,
  }))
}

export async function fetchEmployees(): Promise<EmployeeRecord[]> {
  const { data, error } = await createClient()
    .from('employees')
    .select('id, employee_code, name, email, role_label, shift, active')
    .order('name')
  if (error) throw error
  return (data || []).map(employee => ({ id: employee.employee_code, name: employee.name, email: employee.email, role: employee.role_label, shift: employee.shift, active: employee.active }))
}

export async function fetchExpenses(): Promise<ExpenseRecord[]> {
  const { data, error } = await createClient()
    .from('expenses')
    .select('id, title, category, amount, created_at, method')
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data || []).map(expense => ({ id: String(expense.id), title: expense.title, category: expense.category, amount: Number(expense.amount), date: expense.created_at, method: expense.method }))
}

export async function fetchOpenCashRegister(): Promise<CashRegisterRecord | null> {
  const { data, error } = await createClient()
    .from('cash_register_sessions')
    .select('id, opening_cash, closing_cash, opened_at, closed_at')
    .eq('status', 'open')
    .maybeSingle()
  if (error) throw error
  if (!data) return null
  return { id: Number(data.id), openingCash: Number(data.opening_cash), closingCash: data.closing_cash == null ? null : Number(data.closing_cash), openedAt: data.opened_at, closedAt: data.closed_at }
}
