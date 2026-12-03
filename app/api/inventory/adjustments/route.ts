import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { ApiError } from '@/lib/api/errors'
import { apiSuccess, handleApiRequest } from '@/lib/api/response'
import { parseJsonBody } from '@/lib/api/validation'
import { assertSameOrigin } from '@/lib/auth/request'
import { PERMISSIONS } from '@/lib/auth/permission-codes'
import { requirePermission } from '@/lib/auth/permissions'
import { getPrismaClient } from '@/lib/db/prisma'
import { isValidInventoryQuantity } from '@/lib/inventory-cost'

const adjustmentSchema = z.object({
  productId: z.string().uuid(),
  type: z.enum(['Tambah stok', 'Kurangi stok', 'Hitung stok']),
  quantity: z.number().finite().nonnegative().max(1_000_000),
  reason: z.string().trim().max(500).optional(),
})

export async function GET(): Promise<Response> {
  return handleApiRequest(async () => {
    const actor = await requirePermission(PERMISSIONS.inventoryView)
    const entries = await getPrismaClient().stockLedger.findMany({
      where: { storeId: actor.storeId, movementType: { in: ['ADJUSTMENT', 'RECEIPT_IN', 'TRANSFER_DISPATCH', 'TRANSFER_RECEIPT'] } },
      orderBy: { createdAt: 'desc' },
      take: 200,
      select: { id: true, createdAt: true, quantityDelta: true, movementType: true, reason: true, product: { select: { name: true, sku: true } }, warehouse: { select: { name: true } }, counterWarehouse: { select: { name: true } } },
    })
    return apiSuccess({ movements: entries.map(entry => ({
      id: entry.id,
      date: entry.createdAt.toISOString(),
      product: entry.product.name,
      sku: entry.product.sku,
      kind: ({ ADJUSTMENT: 'Penyesuaian stok', RECEIPT_IN: 'Penerimaan pembelian', TRANSFER_DISPATCH: 'Transfer keluar', TRANSFER_RECEIPT: 'Transfer masuk' } as Record<string, string>)[entry.movementType] ?? entry.movementType,
      quantity: Number(entry.quantityDelta),
      reason: entry.reason ?? '',
      warehouse: entry.counterWarehouse ? `${entry.warehouse.name} → ${entry.counterWarehouse.name}` : entry.warehouse.name,
    })) })
  })
}

export async function POST(request: Request): Promise<Response> {
  return handleApiRequest(async () => {
    assertSameOrigin(request)
    const actor = await requirePermission(PERMISSIONS.inventoryAdjust)
    const input = await parseJsonBody(request, adjustmentSchema)
    if ((input.type === 'Hitung stok' && !isValidInventoryQuantity(input.quantity)) || (input.type !== 'Hitung stok' && !isValidInventoryQuantity(input.quantity))) {
      throw new ApiError(400, 'INVALID_QUANTITY', 'Jumlah stok harus lebih dari 0 dengan maksimal tiga angka desimal.')
    }
    const prisma = getPrismaClient()
    const result = await prisma.$transaction(async tx => {
      const product = await tx.product.findFirst({ where: { storeId: actor.storeId, id: input.productId, isActive: true }, select: { id: true, hpp: true } })
      if (!product) throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'Produk tidak ditemukan.')
      const warehouse = await tx.warehouse.findFirst({ where: { storeId: actor.storeId, code: 'MAIN', isActive: true }, select: { id: true } })
      if (!warehouse) throw new ApiError(409, 'WAREHOUSE_NOT_CONFIGURED', 'Gudang utama belum tersedia.')
      const balance = await tx.stockBalance.findUnique({ where: { storeId_productId_warehouseId: { storeId: actor.storeId, productId: product.id, warehouseId: warehouse.id } }, select: { quantity: true } })
      const current = Number(balance?.quantity ?? 0)
      const delta = input.type === 'Tambah stok' ? input.quantity : input.type === 'Kurangi stok' ? -input.quantity : input.quantity - current
      const counted = current + delta
      if (counted < 0) throw new ApiError(409, 'INSUFFICIENT_STOCK', 'Stok tidak mencukupi untuk pengurangan tersebut.')
      if (delta === 0) throw new ApiError(400, 'NO_STOCK_CHANGE', 'Jumlah hitung sama dengan stok saat ini; tidak ada perubahan untuk dicatat.')
      const adjustment = await tx.inventoryAdjustment.create({
        data: { storeId: actor.storeId, adjustmentNo: `ADJ-${new Date().toISOString().slice(0, 10).replaceAll('-', '')}-${randomUUID().slice(0, 8).toUpperCase()}`, warehouseId: warehouse.id, status: 'POSTED', reason: input.type, note: input.reason?.trim() || null, createdByUserId: actor.id, postedAt: new Date(), idempotencyKey: request.headers.get('idempotency-key')?.trim() || randomUUID() },
        select: { id: true },
      })
      const item = await tx.inventoryAdjustmentItem.create({ data: { storeId: actor.storeId, adjustmentId: adjustment.id, productId: product.id, systemQuantity: current, countedQuantity: counted, quantityDelta: delta, hppSnapshot: product.hpp, note: input.reason?.trim() || null }, select: { id: true } })
      const ledger = await tx.stockLedger.create({ data: { storeId: actor.storeId, productId: product.id, warehouseId: warehouse.id, quantityDelta: delta, movementType: 'ADJUSTMENT', unitCostSnapshot: product.hpp, reason: input.reason?.trim() || input.type, createdByUserId: actor.id }, select: { id: true } })
      await tx.ledgerAdjustmentSource.create({ data: { storeId: actor.storeId, ledgerId: ledger.id, inventoryAdjustmentItemId: item.id, productId: product.id } })
      await tx.stockBalance.upsert({
        where: { storeId_productId_warehouseId: { storeId: actor.storeId, productId: product.id, warehouseId: warehouse.id } },
        create: { storeId: actor.storeId, productId: product.id, warehouseId: warehouse.id, quantity: counted },
        update: { quantity: counted },
      })
      return { adjustmentNo: adjustment.id, quantity: counted }
    }, { isolationLevel: 'Serializable' })
    return apiSuccess(result, 201)
  })
}
