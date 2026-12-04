import { z } from 'zod'
import type { Prisma } from '@/generated/prisma/client'
import { getPosSaleClassification } from '@/lib/tosco'
import { ApiError } from '@/lib/api/errors'
import { apiSuccess, handleApiRequest } from '@/lib/api/response'
import { parseJsonBody } from '@/lib/api/validation'
import { assertSameOrigin } from '@/lib/auth/request'
import { PERMISSIONS } from '@/lib/auth/permission-codes'
import { requirePermission, requireSuperAdmin } from '@/lib/auth/permissions'
import { getPrismaClient } from '@/lib/db/prisma'

const checkoutSchema = z.object({
  items: z.array(z.object({ productId: z.string().uuid(), quantity: z.number().finite().positive().max(10000).refine(value => Math.round(value * 1000) === value * 1000) })).min(1).max(100),
  payment: z.enum(['Tunai', 'Kartu', 'QRIS', 'E-Wallet']),
  cashReceived: z.number().finite().nonnegative().max(999999999999).optional(),
  customerName: z.string().trim().max(180).optional().default(''),
  customerPhone: z.string().trim().max(40).optional().default(''),
})

const cancelSaleSchema = z.object({
  invoice: z.string().trim().min(1).max(100),
  reason: z.string().trim().min(3).max(500),
})

function asSaleView(sale: {
  invoiceNo: string
  soldAt: Date
  total: { toString(): string }
  saleStatus: string
  cancellation: { reason: string } | null
  cashier: { name: string }
  customer: { name: string; phone: string | null } | null
  payments: { method: string; cashReceived: { toString(): string } | null; changeAmount: { toString(): string } }[]
  items: { productId: string; skuSnapshot: string; nameSnapshot: string; categorySnapshot: string | null; quantity: { toString(): string }; unitNameSnapshot: string; unitPrice: { toString(): string } }[]
}) {
  const payment = sale.payments[0]
  return {
    invoice: sale.invoiceNo,
    date: sale.soldAt.toISOString(),
    total: Number(sale.total),
    payment: payment?.method ?? 'Tunai',
    cashReceived: payment?.cashReceived == null ? undefined : Number(payment.cashReceived),
    change: payment ? Number(payment.changeAmount) : undefined,
    status: sale.cancellation ? 'Dibatalkan' : sale.saleStatus === 'COMPLETED' ? 'Selesai' : sale.saleStatus,
    cancelled: Boolean(sale.cancellation),
    cancellationReason: sale.cancellation?.reason,
    customer: sale.customer?.name ?? 'Pelanggan umum',
    customerPhone: sale.customer?.phone ?? '',
    cashier: sale.cashier.name,
    items: sale.items.map(item => ({
      id: item.productId,
      name: item.nameSnapshot,
      sku: item.skuSnapshot,
      quantity: Number(item.quantity),
      price: Number(item.unitPrice),
      category: item.categorySnapshot ?? undefined,
      unit: item.unitNameSnapshot,
    })),
  }
}

const saleSelect = {
  invoiceNo: true,
  soldAt: true,
  total: true,
  saleStatus: true,
  cancellation: { select: { reason: true } },
  cashier: { select: { name: true } },
  customer: { select: { name: true, phone: true } },
  payments: { select: { method: true, cashReceived: true, changeAmount: true }, take: 1 },
  items: { select: { productId: true, skuSnapshot: true, nameSnapshot: true, categorySnapshot: true, quantity: true, unitNameSnapshot: true, unitPrice: true } },
} as const

function getPrismaValidationFields(error: Error) {
  const matches = [...error.message.matchAll(/(?:Unknown argument|Unknown field|Argument|Invalid value for argument)\s+[`'\"]([^`'\"]+)[`'\"]/g)]
  return [...new Set(matches.map(match => match[1]))].slice(0, 6)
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
    const actor = await requirePermission(PERMISSIONS.posView)
    const dateWindow = getDateWindow(request)
    const rows = await getPrismaClient().sale.findMany({
      where: { storeId: actor.storeId, orderType: { in: ['POS', 'TOSCO'] }, ...(dateWindow ? { soldAt: dateWindow } : {}) },
      orderBy: { soldAt: 'desc' },
      take: dateWindow ? 5001 : 100,
      select: saleSelect,
    })
    const truncated = Boolean(dateWindow && rows.length > 5000)
    const sales = rows.slice(0, 5000).map(asSaleView)
    return apiSuccess({ sales, truncated })
  })
}

export async function POST(request: Request): Promise<Response> {
  return handleApiRequest(async () => {
    assertSameOrigin(request)
    const actor = await requirePermission(PERMISSIONS.posCheckout)
    const input = await parseJsonBody(request, checkoutSchema)
    const idempotencyKey = request.headers.get('idempotency-key')?.trim()
    if (!idempotencyKey || idempotencyKey.length > 160) throw new ApiError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Kunci transaksi tidak valid. Silakan coba lagi.')

    const quantities = new Map<string, number>()
    for (const item of input.items) quantities.set(item.productId, (quantities.get(item.productId) ?? 0) + item.quantity)
    if ([...quantities.values()].some(quantity => quantity > 10000)) throw new ApiError(400, 'INVALID_QUANTITY', 'Jumlah produk melewati batas transaksi.')

    const prisma = getPrismaClient()
    let checkoutStage = 'checking idempotency key'
    const saved = await prisma.$transaction(async tx => {
      const existingSale = await tx.sale.findFirst({ where: { storeId: actor.storeId, idempotencyKey }, select: saleSelect })
      if (existingSale) return { sale: existingSale, repeated: true }

      checkoutStage = 'checking cashier session'
      const openSession = await tx.cashSession.findFirst({
        where: { storeId: actor.storeId, userId: actor.id, status: 'OPEN' },
        orderBy: { openedAt: 'desc' },
        select: { id: true, warehouseId: true },
      })
      checkoutStage = 'preparing warehouse'
      const warehouse = openSession
        ? { id: openSession.warehouseId }
        : await tx.warehouse.upsert({
          where: { storeId_code: { storeId: actor.storeId, code: 'MAIN' } },
          create: { storeId: actor.storeId, code: 'MAIN', name: 'Gudang Utama' },
          update: { isActive: true },
          select: { id: true },
        })
      checkoutStage = 'loading product records'
      const products = await tx.product.findMany({
        where: { storeId: actor.storeId, isActive: true, id: { in: [...quantities.keys()] } },
        select: { id: true, sku: true, name: true, salePrice: true, hpp: true, category: { select: { name: true } }, baseUnit: { select: { name: true } } },
      })
      if (products.length !== quantities.size) throw new ApiError(400, 'PRODUCT_UNAVAILABLE', 'Satu atau lebih produk tidak tersedia.')

      checkoutStage = 'checking stock availability'
      const stockRows = await tx.stockBalance.findMany({ where: { storeId: actor.storeId, warehouseId: warehouse.id, productId: { in: [...quantities.keys()] } }, select: { productId: true, quantity: true } })
      const stockByProduct = new Map(stockRows.map(row => [row.productId, Number(row.quantity)]))
      const itemRows = products.map(product => {
        const quantity = quantities.get(product.id)!
        const available = stockByProduct.get(product.id) ?? 0
        if (available < quantity) throw new ApiError(409, 'INSUFFICIENT_STOCK', `Stok ${product.name} tidak mencukupi. Tersedia ${available}.`)
        const unitPrice = Number(product.salePrice)
        return { product, quantity, unitPrice, lineTotal: Math.round(unitPrice * quantity * 100) / 100 }
      })
      const total = Math.round(itemRows.reduce((sum, item) => sum + item.lineTotal, 0) * 100) / 100
      const classification = getPosSaleClassification(itemRows.map(({ product }) => product.category.name))
      if (input.payment === 'Tunai' && (input.cashReceived ?? 0) < total) throw new ApiError(400, 'INSUFFICIENT_PAYMENT', 'Nominal tunai belum mencukupi.')

      checkoutStage = 'resolving customer'
      let customerId: string | undefined
      const customerName = input.customerName.trim()
      const customerPhone = input.customerPhone.trim()
      if (customerName || customerPhone) {
        const customer = customerPhone
          ? await tx.customer.findFirst({ where: { storeId: actor.storeId, phone: customerPhone, isActive: true }, select: { id: true } })
          : null
        customerId = customer?.id ?? (await tx.customer.create({ data: { storeId: actor.storeId, name: customerName || 'Pelanggan umum', phone: customerPhone || null }, select: { id: true } })).id
      }

      const now = new Date()
      const invoiceNo = `POS-${now.toISOString().slice(0, 10).replaceAll('-', '')}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`
      const saleItemData: Prisma.SaleItemUncheckedCreateWithoutSaleInput[] = itemRows.map(({ product, quantity, unitPrice, lineTotal }) => ({
        productId: product.id,
        skuSnapshot: product.sku,
        nameSnapshot: product.name,
        categorySnapshot: product.category.name,
        quantity,
        unitNameSnapshot: product.baseUnit.name,
        unitPrice,
        hppSnapshot: product.hpp,
        lineTotal,
      }))
      checkoutStage = 'creating sale and line items'
      const sale = await tx.sale.create({
        data: {
          storeId: actor.storeId,
          invoiceNo,
          orderType: classification.orderType,
          customerId,
          cashierUserId: actor.id,
          cashSessionId: openSession?.id,
          warehouseId: warehouse.id,
          saleStatus: 'COMPLETED',
          fulfillmentStatus: classification.fulfillmentStatus,
          subtotal: total,
          total,
          soldAt: now,
          idempotencyKey,
          items: { create: saleItemData },
        },
        select: { id: true, items: { select: { id: true, productId: true, quantity: true, hppSnapshot: true } } },
      })
      checkoutStage = 'recording payment'
      const cashReceived = input.payment === 'Tunai' ? input.cashReceived ?? 0 : undefined
      await tx.payment.create({
        data: {
          storeId: actor.storeId,
          saleId: sale.id,
          method: input.payment,
          amount: total,
          cashReceived,
          changeAmount: input.payment === 'Tunai' ? (cashReceived ?? 0) - total : 0,
          paymentStatus: 'SUCCEEDED',
          paidAt: now,
          idempotencyKey,
        },
      })

      checkoutStage = 'posting stock ledger entries'
      for (const item of sale.items) {
        const quantity = quantities.get(item.productId)!
        const changed = await tx.stockBalance.updateMany({
          where: { storeId: actor.storeId, productId: item.productId, warehouseId: warehouse.id, quantity: { gte: quantity } },
          data: { quantity: { decrement: quantity } },
        })
        if (!changed.count) throw new ApiError(409, 'INSUFFICIENT_STOCK', 'Stok berubah saat checkout. Silakan muat ulang katalog.')
        const ledger = await tx.stockLedger.create({
          data: {
            storeId: actor.storeId,
            productId: item.productId,
            warehouseId: warehouse.id,
            quantityDelta: -quantity,
            movementType: 'SALE_OUT',
            unitCostSnapshot: item.hppSnapshot,
            reason: invoiceNo,
            createdByUserId: actor.id,
          },
          select: { id: true },
        })
        await tx.ledgerSaleSource.create({ data: { storeId: actor.storeId, ledgerId: ledger.id, saleItemId: item.id, productId: item.productId } })
      }

      checkoutStage = 'loading saved receipt'
      const created = await tx.sale.findUniqueOrThrow({ where: { id: sale.id }, select: saleSelect })
      return { sale: created, repeated: false }
    }, { isolationLevel: 'Serializable' }).catch(error => {
      if (error instanceof Error && error.name === 'PrismaClientValidationError') {
        console.error('[api/pos] Checkout validation failed', { stage: checkoutStage, fields: getPrismaValidationFields(error) })
      }
      throw error
    })

    return apiSuccess({ sale: asSaleView(saved.sale), repeated: saved.repeated }, saved.repeated ? 200 : 201)
  })
}

export async function PATCH(request: Request): Promise<Response> {
  return handleApiRequest(async () => {
    assertSameOrigin(request)
    const actor = await requireSuperAdmin()
    const input = await parseJsonBody(request, cancelSaleSchema)
    const prisma = getPrismaClient()

    const result = await prisma.$transaction(async tx => {
      const sale = await tx.sale.findFirst({
        where: { storeId: actor.storeId, invoiceNo: input.invoice, orderType: { in: ['POS', 'TOSCO'] } },
        select: {
          id: true,
          invoiceNo: true,
          saleStatus: true,
          warehouseId: true,
          total: true,
          cancellation: { select: { id: true } },
          returns: { select: { id: true } },
          refunds: { select: { id: true } },
          items: { select: { productId: true, quantity: true, hppSnapshot: true, returnedQuantity: true } },
        },
      })
      if (!sale) throw new ApiError(404, 'SALE_NOT_FOUND', 'Transaksi tidak ditemukan.')
      if (sale.cancellation) return { invoice: sale.invoiceNo, repeated: true }
      if (sale.saleStatus !== 'COMPLETED') throw new ApiError(409, 'SALE_NOT_CANCELLABLE', 'Hanya transaksi selesai yang dapat dibatalkan.')
      if (sale.returns.length || sale.refunds.length || sale.items.some(item => Number(item.returnedQuantity) > 0)) {
        throw new ApiError(409, 'SALE_HAS_RETURNS', 'Transaksi yang sudah memiliki retur atau refund tidak dapat dibatalkan dari riwayat POS.')
      }
      if (!sale.items.length) throw new ApiError(409, 'SALE_HAS_NO_ITEMS', 'Transaksi tidak memiliki rincian produk untuk dipulihkan.')

      const productIds = sale.items.map(item => item.productId)
      const balances = await tx.stockBalance.findMany({
        where: { storeId: actor.storeId, warehouseId: sale.warehouseId, productId: { in: productIds } },
        select: { productId: true, quantity: true },
      })
      const balanceByProduct = new Map(balances.map(balance => [balance.productId, Number(balance.quantity)]))
      const now = new Date()
      const adjustmentNo = `ADJ-${now.toISOString().slice(0, 10).replaceAll('-', '')}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`
      const adjustment = await tx.inventoryAdjustment.create({
        data: {
          storeId: actor.storeId,
          adjustmentNo,
          warehouseId: sale.warehouseId,
          status: 'POSTED',
          reason: 'Pembatalan POS',
          note: `Pembatalan ${sale.invoiceNo}: ${input.reason}`,
          createdByUserId: actor.id,
          postedAt: now,
          idempotencyKey: `POS-CANCEL-${sale.id}`,
        },
        select: { id: true, adjustmentNo: true },
      })
      await tx.saleCancellation.create({
        data: {
          storeId: actor.storeId,
          saleId: sale.id,
          inventoryAdjustmentId: adjustment.id,
          reason: input.reason,
          cancelledByUserId: actor.id,
          cancelledAt: now,
        },
      })

      for (const item of sale.items) {
        const quantity = Number(item.quantity)
        const current = balanceByProduct.get(item.productId) ?? 0
        const next = current + quantity
        const adjustmentItem = await tx.inventoryAdjustmentItem.create({
          data: {
            storeId: actor.storeId,
            adjustmentId: adjustment.id,
            productId: item.productId,
            systemQuantity: current,
            countedQuantity: next,
            quantityDelta: quantity,
            hppSnapshot: item.hppSnapshot,
            note: `Pemulihan stok transaksi ${sale.invoiceNo}`,
          },
          select: { id: true },
        })
        const ledger = await tx.stockLedger.create({
          data: {
            storeId: actor.storeId,
            productId: item.productId,
            warehouseId: sale.warehouseId,
            quantityDelta: quantity,
            movementType: 'ADJUSTMENT',
            unitCostSnapshot: item.hppSnapshot,
            reason: `Pembatalan transaksi ${sale.invoiceNo}: ${input.reason}`,
            createdByUserId: actor.id,
          },
          select: { id: true },
        })
        await tx.ledgerAdjustmentSource.create({
          data: { storeId: actor.storeId, ledgerId: ledger.id, inventoryAdjustmentItemId: adjustmentItem.id, productId: item.productId },
        })
        await tx.stockBalance.upsert({
          where: { storeId_productId_warehouseId: { storeId: actor.storeId, productId: item.productId, warehouseId: sale.warehouseId } },
          create: { storeId: actor.storeId, productId: item.productId, warehouseId: sale.warehouseId, quantity },
          update: { quantity: { increment: quantity } },
        })
      }

      await tx.payment.updateMany({
        where: { storeId: actor.storeId, saleId: sale.id, paymentStatus: 'SUCCEEDED' },
        data: { paymentStatus: 'CANCELLED' },
      })
      await tx.auditLog.create({
        data: {
          storeId: actor.storeId,
          actorUserId: actor.id,
          action: 'POS_SALE_CANCELLED',
          entityType: 'SALE',
          entityId: sale.invoiceNo,
          beforeData: { status: sale.saleStatus, total: Number(sale.total) },
          afterData: { status: 'CANCELLED', reason: input.reason, stockAdjustmentNo: adjustment.adjustmentNo },
        },
      })

      return { invoice: sale.invoiceNo, repeated: false }
    }, { isolationLevel: 'Serializable' })

    return apiSuccess({ invoice: result.invoice, status: 'Dibatalkan', repeated: result.repeated })
  })
}


const deleteSaleSchema = z.object({ invoice: z.string().trim().min(1).max(100) })

export async function DELETE(request: Request): Promise<Response> {
  return handleApiRequest(async () => {
    assertSameOrigin(request)
    const actor = await requireSuperAdmin()
    const input = await parseJsonBody(request, deleteSaleSchema)
    const result = await getPrismaClient().$transaction(async tx => {
      const sale = await tx.sale.findFirst({
        where: { storeId: actor.storeId, invoiceNo: input.invoice, orderType: { in: ['POS', 'TOSCO'] } },
        select: {
          id: true,
          invoiceNo: true,
          saleStatus: true,
          warehouseId: true,
          cashSession: { select: { status: true } },
          items: { select: { id: true, productId: true, quantity: true } },
          payments: { select: { id: true, method: true, paymentStatus: true } },
          returns: { select: { id: true } },
          refunds: { select: { id: true } },
          cancellation: { select: { id: true } },
        },
      })
      if (!sale) throw new ApiError(404, 'SALE_NOT_FOUND', 'Transaksi tidak ditemukan.')
      if (sale.saleStatus !== 'COMPLETED' || sale.cancellation) throw new ApiError(409, 'SALE_NOT_DELETABLE', 'Hanya transaksi selesai yang belum dibatalkan yang dapat dihapus.')
      if (sale.returns.length || sale.refunds.length || sale.items.length === 0) {
        throw new ApiError(409, 'SALE_HAS_DEPENDENCIES', 'Transaksi memiliki retur, refund, atau rincian yang tidak lengkap sehingga tidak dapat dihapus.')
      }
      if (sale.cashSession?.status === 'CLOSED') {
        throw new ApiError(409, 'CASH_SESSION_CLOSED', 'Transaksi berada pada sesi kasir yang sudah ditutup. Koreksi rekonsiliasi kas terlebih dahulu.')
      }
      if (sale.payments.length !== 1 || sale.payments.some(payment => payment.method !== 'Tunai' || payment.paymentStatus !== 'SUCCEEDED')) {
        throw new ApiError(409, 'EXTERNAL_REFUND_REQUIRED', 'Hapus ditolak. Pembayaran non-tunai harus direfund dan diverifikasi melalui penyedia pembayaran terlebih dahulu.')
      }

      const quantities = new Map<string, number>()
      for (const item of sale.items) quantities.set(item.productId, (quantities.get(item.productId) ?? 0) + Number(item.quantity))
      for (const [productId, quantity] of quantities) {
        await tx.stockBalance.upsert({
          where: { storeId_productId_warehouseId: { storeId: actor.storeId, productId, warehouseId: sale.warehouseId } },
          create: { storeId: actor.storeId, productId, warehouseId: sale.warehouseId, quantity },
          update: { quantity: { increment: quantity } },
        })
      }

      const saleItemIds = sale.items.map(item => item.id)
      const sources = await tx.ledgerSaleSource.findMany({
        where: { storeId: actor.storeId, saleItemId: { in: saleItemIds } },
        select: { ledgerId: true },
      })
      const ledgerIds = sources.map(source => source.ledgerId)
      if (ledgerIds.length !== saleItemIds.length) {
        throw new ApiError(409, 'SALE_LEDGER_INCOMPLETE', 'Jurnal stok transaksi tidak lengkap. Penghapusan dibatalkan agar saldo stok tetap konsisten.')
      }

      await tx.ledgerSaleSource.deleteMany({ where: { storeId: actor.storeId, saleItemId: { in: saleItemIds } } })
      await tx.stockLedger.deleteMany({ where: { storeId: actor.storeId, id: { in: ledgerIds } } })
      await tx.payment.deleteMany({ where: { storeId: actor.storeId, saleId: sale.id } })
      await tx.saleItem.deleteMany({ where: { storeId: actor.storeId, saleId: sale.id } })
      await tx.sale.delete({ where: { id: sale.id } })
      return { invoice: sale.invoiceNo }
    }, { isolationLevel: 'Serializable' })
    return apiSuccess({ invoice: result.invoice, status: 'DELETED' })
  })
}
