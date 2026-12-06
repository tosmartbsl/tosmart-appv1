import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { ApiError } from '@/lib/api/errors'
import { apiSuccess, handleApiRequest } from '@/lib/api/response'
import { parseJsonBody } from '@/lib/api/validation'
import { assertSameOrigin } from '@/lib/auth/request'
import { PERMISSIONS } from '@/lib/auth/permission-codes'
import { requireAnyPermission, requirePermission, requireSuperAdmin } from '@/lib/auth/permissions'
import { getPrismaClient } from '@/lib/db/prisma'
import { calculateMovingAverageHpp, isValidInventoryQuantity, toStockQuantity } from '@/lib/inventory-cost'

const lineSchema = z.object({
  productId: z.string().uuid(),
  quantity: z.number().finite().positive().max(1_000_000),
  purchaseUnit: z.string().trim().min(1).max(80),
  purchasePrice: z.number().finite().positive().max(999_999_999_999),
  sellingPrice: z.number().finite().positive().max(999_999_999_999).optional(),
})
const createSchema = z.object({
  supplier: z.string().trim().min(1).max(180),
  note: z.string().trim().max(2000).optional(),
  items: z.array(lineSchema).min(1).max(100),
})
const approveSchema = z.object({ action: z.literal('approve'), purchaseId: z.string().uuid() })
const receiveSchema = z.object({
  action: z.literal('receive'),
  purchaseId: z.string().uuid(),
  items: z.array(z.object({ itemId: z.string().uuid(), quantity: z.number().finite().positive().max(1_000_000) })).min(1).max(100),
})
const updateSchema = z.discriminatedUnion('action', [approveSchema, receiveSchema])
const purchaseSelect = {
  id: true,
  poNo: true,
  status: true,
  orderedAt: true,
  note: true,
  total: true,
  supplier: { select: { name: true } },
  items: {
    select: {
      id: true,
      productId: true,
      quantityOrdered: true,
      quantityReceived: true,
      purchaseUnitNameSnapshot: true,
      baseUnitNameSnapshot: true,
      conversionFactor: true,
      unitPricePurchase: true,
      suggestedSalePrice: true,
      salePriceUnit: true,
      product: { select: { name: true, sku: true } },
    },
  },
} as const

function purchaseView(row: Awaited<ReturnType<typeof loadPurchases>>[number]) {
  return {
    id: row.poNo,
    purchaseId: row.id,
    supplier: row.supplier.name,
    date: row.orderedAt.toISOString(),
    total: Number(row.total),
    note: row.note ?? undefined,
    status: ({ DRAFT: 'Draft', PENDING: 'Pending', APPROVED: 'Approved', ORDERED: 'Ordered', PARTIALLY_RECEIVED: 'Partially Received', RECEIVED: 'Received', CANCELLED: 'Cancelled' } as Record<string, string>)[row.status] ?? row.status,
    items: row.items.map(item => ({
      id: item.id,
      productId: item.productId,
      name: item.product.name,
      sku: item.product.sku,
      quantity: Number(item.quantityOrdered),
      received: Number(item.quantityReceived),
      price: Number(item.unitPricePurchase),
      purchaseUnit: item.purchaseUnitNameSnapshot,
      stockUnit: item.baseUnitNameSnapshot,
      conversionFactor: Number(item.conversionFactor),
      sellingPrice: item.suggestedSalePrice == null ? undefined : Number(item.suggestedSalePrice),
      sellingPriceUnit: item.salePriceUnit === item.purchaseUnitNameSnapshot ? 'purchase' as const : 'stock' as const,
    })),
  }
}

async function loadPurchases(storeId: string, dateWindow?: { gte: Date; lt: Date } | null) {
  return getPrismaClient().purchaseOrder.findMany({
    where: { storeId, ...(dateWindow ? { orderedAt: dateWindow } : {}) },
    orderBy: [{ orderedAt: 'desc' }, { createdAt: 'desc' }],
    take: dateWindow ? 5001 : 200,
    select: purchaseSelect,
  })
}

function getDateWindow(request: Request) {
  const url = new URL(request.url)
  const from = url.searchParams.get('from')
  const to = url.searchParams.get('to')
  if (!from && !to) return null
  const start = from ? new Date(from) : null
  const end = to ? new Date(to) : null
  if (!start || !end || Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
    throw new ApiError(400, 'INVALID_DATE_RANGE', 'Rentang tanggal laporan tidak valid.')
  }
  return { gte: start, lt: end }
}

export async function GET(request: Request): Promise<Response> {
  return handleApiRequest(async () => {
    const url = new URL(request.url)
    const dashboardSummaryOnly = url.searchParams.get('summary') === 'dashboard'
    const actor = dashboardSummaryOnly
      ? await requirePermission(PERMISSIONS.dashboardView)
      : await requireAnyPermission([PERMISSIONS.purchasingView, PERMISSIONS.reportsView])
    const dateWindow = getDateWindow(request)
    const prisma = getPrismaClient()

    if (dashboardSummaryOnly) {
      // Dashboard-only readers receive aggregate inputs only: no PO number, supplier,
      // note, line items, or other purchasing-module details leave the server.
      const rows = await prisma.purchaseOrder.findMany({
        where: { storeId: actor.storeId, ...(dateWindow ? { orderedAt: dateWindow } : {}) },
        orderBy: [{ orderedAt: 'desc' }, { createdAt: 'desc' }],
        take: dateWindow ? 5001 : 200,
        select: { poNo: true, status: true, orderedAt: true, total: true },
      })
      const hiddenRows = rows.length
        ? await prisma.auditLog.findMany({
            where: { storeId: actor.storeId, entityType: 'PURCHASE_ORDER', action: 'PURCHASE_ORDER_HIDDEN', entityId: { in: rows.map(row => row.poNo) } },
            select: { entityId: true },
          })
        : []
      const hiddenPoNumbers = new Set(hiddenRows.map(row => row.entityId))
      const visibleRows = rows.filter(row => !hiddenPoNumbers.has(row.poNo)).slice(0, 5000)
      return apiSuccess({
        purchases: visibleRows.map(row => ({
          date: row.orderedAt.toISOString(),
          total: Number(row.total),
          status: row.status === 'CANCELLED' ? 'Cancelled' : row.status,
        })),
      })
    }

    const [rows, suppliers] = await Promise.all([
      loadPurchases(actor.storeId, dateWindow),
      prisma.supplier.findMany({ where: { storeId: actor.storeId, isActive: true }, orderBy: { name: 'asc' }, select: { id: true, name: true, phone: true } }),
    ])
    const hiddenRows = rows.length
      ? await prisma.auditLog.findMany({
          where: { storeId: actor.storeId, entityType: 'PURCHASE_ORDER', action: 'PURCHASE_ORDER_HIDDEN', entityId: { in: rows.map(row => row.poNo) } },
          select: { entityId: true },
        })
      : []
    const hiddenPoNumbers = new Set(hiddenRows.map(row => row.entityId))
    const visibleRows = rows.filter(row => !hiddenPoNumbers.has(row.poNo))
    const truncated = Boolean(dateWindow && rows.length > 5000)
    return apiSuccess({ purchases: visibleRows.slice(0, 5000).map(purchaseView), suppliers, truncated })
  })
}

export async function POST(request: Request): Promise<Response> {
  return handleApiRequest(async () => {
    assertSameOrigin(request)
    const actor = await requirePermission(PERMISSIONS.purchasingCreate)
    const input = await parseJsonBody(request, createSchema)
    const ids = input.items.map(item => item.productId)
    if (new Set(ids).size !== ids.length || input.items.some(item => !isValidInventoryQuantity(item.quantity))) {
      throw new ApiError(400, 'INVALID_PURCHASE_ITEMS', 'Produk harus unik dan jumlah harus menggunakan maksimal tiga angka desimal.')
    }

    const prisma = getPrismaClient()
    const created = await prisma.$transaction(async tx => {
      const products = await tx.product.findMany({
        where: { storeId: actor.storeId, isActive: true, id: { in: ids } },
        select: {
          id: true, name: true, baseUnitId: true, hpp: true,
          baseUnit: { select: { name: true } },
          purchaseUnits: { where: { isActive: true }, select: { factorToBase: true, unit: { select: { name: true } } } },
        },
      })
      if (products.length !== ids.length) throw new ApiError(400, 'PRODUCT_UNAVAILABLE', 'Satu atau lebih produk tidak tersedia di katalog toko.')
      const lineData = input.items.map(line => {
        const product = products.find(row => row.id === line.productId)!
        const units = [{ name: product.baseUnit.name, factor: 1 }, ...product.purchaseUnits.map(unit => ({ name: unit.unit.name, factor: Number(unit.factorToBase) }))]
        const unit = units.find(option => option.name === line.purchaseUnit)
        if (!unit) throw new ApiError(400, 'PURCHASE_UNIT_UNAVAILABLE', `Satuan ${line.purchaseUnit} belum dikonfigurasi untuk ${product.name}.`)
        return {
          productId: product.id,
          quantityOrdered: line.quantity,
          purchaseUnitNameSnapshot: line.purchaseUnit,
          baseUnitNameSnapshot: product.baseUnit.name,
          conversionFactor: unit.factor,
          unitPricePurchase: line.purchasePrice,
          suggestedSalePrice: line.sellingPrice === undefined ? null : line.sellingPrice,
          salePriceUnit: line.sellingPrice === undefined ? null : line.purchaseUnit,
          lineTotal: Math.round(line.quantity * line.purchasePrice * 100) / 100,
        }
      })
      const existingSupplier = await tx.supplier.findFirst({ where: { storeId: actor.storeId, isActive: true, name: { equals: input.supplier, mode: 'insensitive' } }, select: { id: true } })
      const supplierId = existingSupplier?.id ?? (await tx.supplier.create({ data: { storeId: actor.storeId, name: input.supplier.trim() }, select: { id: true } })).id
      const now = new Date()
      const order = await tx.purchaseOrder.create({
        data: {
          storeId: actor.storeId,
          poNo: `PO-${now.toISOString().slice(0, 10).replaceAll('-', '')}-${randomUUID().slice(0, 8).toUpperCase()}`,
          supplierId,
          status: 'PENDING',
          orderedAt: now,
          note: input.note || null,
          total: lineData.reduce((sum, item) => sum + item.lineTotal, 0),
          createdByUserId: actor.id,
          items: { create: lineData },
        },
        select: { id: true },
      })
      return tx.purchaseOrder.findUniqueOrThrow({ where: { id: order.id }, select: purchaseSelect })
    }, { isolationLevel: 'Serializable' })
    return apiSuccess({ purchase: purchaseView(created) }, 201)
  })
}

export async function DELETE(request: Request): Promise<Response> {
  return handleApiRequest(async () => {
    assertSameOrigin(request)
    const actor = await requireSuperAdmin()
    const input = await parseJsonBody(request, z.object({ purchaseId: z.string().uuid(), reason: z.string().trim().min(3).max(500) }))
    const prisma = getPrismaClient()
    const order = await prisma.purchaseOrder.findFirst({
      where: { id: input.purchaseId, storeId: actor.storeId },
      select: { id: true, poNo: true, status: true, orderedAt: true, total: true, supplier: { select: { name: true } }, items: { select: { productId: true, quantityOrdered: true, quantityReceived: true, unitPricePurchase: true } } },
    })
    if (!order) throw new ApiError(404, 'PURCHASE_NOT_FOUND', 'Pesanan pembelian tidak ditemukan.')
    const existingHide = await prisma.auditLog.findFirst({
      where: { storeId: actor.storeId, entityType: 'PURCHASE_ORDER', entityId: order.poNo, action: 'PURCHASE_ORDER_HIDDEN' },
      select: { id: true },
    })
    if (existingHide) throw new ApiError(409, 'PURCHASE_ALREADY_HIDDEN', 'Pesanan pembelian ini sudah dihapus dari riwayat.')
    await prisma.auditLog.create({
      data: {
        storeId: actor.storeId, actorUserId: actor.id, action: 'PURCHASE_ORDER_HIDDEN',
        entityType: 'PURCHASE_ORDER', entityId: order.poNo,
        beforeData: {
          poNo: order.poNo, status: order.status, orderedAt: order.orderedAt.toISOString(),
          supplier: order.supplier.name, total: Number(order.total),
          items: order.items.map(item => ({ productId: item.productId, quantityOrdered: Number(item.quantityOrdered), quantityReceived: Number(item.quantityReceived), unitPrice: Number(item.unitPricePurchase) })),
        },
        afterData: { hidden: true, reason: input.reason, stockAndLedgerPreserved: true },
      },
    })
    return apiSuccess({ purchase: order.poNo, status: 'HIDDEN' })
  })
}

export async function PATCH(request: Request): Promise<Response> {
  return handleApiRequest(async () => {
    assertSameOrigin(request)
    const input = await parseJsonBody(request, updateSchema)
    const actor = await requirePermission(input.action === 'approve' ? PERMISSIONS.purchasingApprove : PERMISSIONS.purchasingReceive)
    const prisma = getPrismaClient()
    const updated = await prisma.$transaction(async tx => {
      const order = await tx.purchaseOrder.findFirst({
        where: { id: input.purchaseId, storeId: actor.storeId },
        select: { id: true, poNo: true, status: true, items: { select: { id: true, productId: true, quantityOrdered: true, quantityReceived: true, conversionFactor: true, unitPricePurchase: true, suggestedSalePrice: true, purchaseUnitNameSnapshot: true, salePriceUnit: true } } },
      })
      if (!order) throw new ApiError(404, 'PURCHASE_NOT_FOUND', 'Pesanan pembelian tidak ditemukan.')

      if (input.action === 'approve') {
        if (order.status !== 'PENDING' && order.status !== 'DRAFT') throw new ApiError(409, 'PURCHASE_NOT_APPROVABLE', 'Status pesanan ini tidak dapat disetujui.')
        await tx.purchaseOrder.update({ where: { id: order.id }, data: { status: 'APPROVED', approvedByUserId: actor.id, approvedAt: new Date() } })
      } else {
        if (!['APPROVED', 'ORDERED', 'PARTIALLY_RECEIVED'].includes(order.status)) throw new ApiError(409, 'PURCHASE_NOT_RECEIVABLE', 'Pesanan harus disetujui sebelum menerima barang.')
        if (new Set(input.items.map(item => item.itemId)).size !== input.items.length) throw new ApiError(400, 'DUPLICATE_RECEIPT_ITEM', 'Setiap item penerimaan hanya boleh dicantumkan satu kali.')
        const warehouse = await tx.warehouse.findFirst({ where: { storeId: actor.storeId, code: 'MAIN', isActive: true }, select: { id: true } })
        if (!warehouse) throw new ApiError(409, 'WAREHOUSE_NOT_CONFIGURED', 'Gudang utama belum tersedia.')
        const receipt = await tx.goodsReceipt.create({
          data: {
            storeId: actor.storeId,
            receiptNo: `GR-${new Date().toISOString().slice(0, 10).replaceAll('-', '')}-${randomUUID().slice(0, 8).toUpperCase()}`,
            purchaseOrderId: order.id,
            warehouseId: warehouse.id,
            status: 'POSTED',
            receivedByUserId: actor.id,
            idempotencyKey: request.headers.get('idempotency-key')?.trim() || randomUUID(),
          },
          select: { id: true },
        })
        for (const received of input.items) {
          const line = order.items.find(item => item.id === received.itemId)
          if (!line) throw new ApiError(400, 'PURCHASE_ITEM_NOT_FOUND', 'Item penerimaan tidak sesuai dengan pesanan.')
          const quantity = Number(line.quantityReceived) + received.quantity
          if (!isValidInventoryQuantity(received.quantity) || quantity > Number(line.quantityOrdered) + 0.000001) throw new ApiError(400, 'INVALID_RECEIPT_QUANTITY', 'Jumlah penerimaan melebihi sisa pesanan atau presisi yang diizinkan.')
          const product = await tx.product.findFirst({ where: { storeId: actor.storeId, id: line.productId, isActive: true }, select: { id: true, hpp: true } })
          if (!product) throw new ApiError(400, 'PRODUCT_UNAVAILABLE', 'Produk pesanan tidak lagi tersedia.')
          const baseQuantity = toStockQuantity(received.quantity, Number(line.conversionFactor))
          if (!isValidInventoryQuantity(baseQuantity)) throw new ApiError(400, 'INVALID_BASE_QUANTITY', 'Hasil konversi stok tidak valid.')
          const unitCostBase = Number(line.unitPricePurchase) / Number(line.conversionFactor)
          const balance = await tx.stockBalance.findUnique({ where: { storeId_productId_warehouseId: { storeId: actor.storeId, productId: product.id, warehouseId: warehouse.id } }, select: { quantity: true } })
          const currentQuantity = Number(balance?.quantity ?? 0)
          const currentCost = Number(product.hpp)
          const nextCost = calculateMovingAverageHpp({ currentStock: currentQuantity, currentHpp: currentCost, purchaseQuantity: baseQuantity, purchasePrice: unitCostBase, unitsPerPurchase: 1 })
          const receiptItem = await tx.goodsReceiptItem.create({
            data: {
              storeId: actor.storeId,
              goodsReceiptId: receipt.id,
              purchaseOrderItemId: line.id,
              quantityPurchaseUnit: received.quantity,
              conversionFactorSnapshot: line.conversionFactor,
              quantityBaseUnit: baseQuantity,
              unitCostPurchaseActual: line.unitPricePurchase,
              unitCostBaseActual: unitCostBase,
              costSource: 'RECEIPT_INVOICE',
            },
            select: { id: true },
          })
          const ledger = await tx.stockLedger.create({
            data: { storeId: actor.storeId, productId: product.id, warehouseId: warehouse.id, quantityDelta: baseQuantity, movementType: 'RECEIPT_IN', unitCostSnapshot: unitCostBase, reason: order.poNo, createdByUserId: actor.id },
            select: { id: true },
          })
          await tx.ledgerReceiptSource.create({ data: { storeId: actor.storeId, ledgerId: ledger.id, goodsReceiptItemId: receiptItem.id, productId: product.id } })
          await tx.stockBalance.upsert({
            where: { storeId_productId_warehouseId: { storeId: actor.storeId, productId: product.id, warehouseId: warehouse.id } },
            create: { storeId: actor.storeId, productId: product.id, warehouseId: warehouse.id, quantity: baseQuantity },
            update: { quantity: { increment: baseQuantity } },
          })
          await tx.product.update({ where: { id: product.id }, data: { hpp: nextCost, ...(line.suggestedSalePrice != null ? { salePrice: Number(line.suggestedSalePrice) / (line.salePriceUnit === line.purchaseUnitNameSnapshot ? Number(line.conversionFactor) : 1) } : {}) } })
          await tx.purchaseOrderItem.update({ where: { id: line.id }, data: { quantityReceived: quantity } })
        }
        const refreshed = await tx.purchaseOrder.findUniqueOrThrow({ where: { id: order.id }, select: { items: { select: { quantityOrdered: true, quantityReceived: true } } } })
        const complete = refreshed.items.every(item => Number(item.quantityReceived) >= Number(item.quantityOrdered) - 0.000001)
        await tx.purchaseOrder.update({ where: { id: order.id }, data: { status: complete ? 'RECEIVED' : 'PARTIALLY_RECEIVED' } })
      }
      const result = await tx.purchaseOrder.findUniqueOrThrow({ where: { id: order.id }, select: purchaseSelect })
      return purchaseView(result)
    }, { isolationLevel: 'Serializable' })
    return apiSuccess({ purchase: updated })
  })
}
