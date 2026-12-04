import { z } from 'zod'
import { ApiError } from '@/lib/api/errors'
import { apiSuccess, handleApiRequest } from '@/lib/api/response'
import { parseJsonBody } from '@/lib/api/validation'
import { assertSameOrigin } from '@/lib/auth/request'
import { PERMISSIONS } from '@/lib/auth/permission-codes'
import { requirePermission } from '@/lib/auth/permissions'
import { getPrismaClient } from '@/lib/db/prisma'
import { TOSCO_CATEGORY } from '@/lib/tosco'

const fulfillmentSchema = z.object({ invoice: z.string().trim().min(1).max(100), status: z.enum(['ready', 'completed']) })
const orderSelect = {
  invoiceNo: true,
  soldAt: true,
  total: true,
  saleStatus: true,
  fulfillmentStatus: true,
  cashier: { select: { name: true } },
  customer: { select: { name: true } },
  payments: { select: { method: true }, take: 1 },
  items: { select: { productId: true, skuSnapshot: true, nameSnapshot: true, categorySnapshot: true, quantity: true, unitPrice: true } },
} as const

function toOrder(row: Awaited<ReturnType<typeof loadOrders>>[number]) {
  return {
    invoice: row.invoiceNo,
    date: row.soldAt.toISOString(),
    total: Number(row.total),
    payment: row.payments[0]?.method ?? 'Tunai',
    status: row.saleStatus === 'COMPLETED' ? 'Selesai' : row.saleStatus,
    orderStatus: row.fulfillmentStatus === 'COMPLETED' ? 'completed' as const : 'waiting' as const,
    customer: row.customer?.name ?? 'Pelanggan umum',
    cashier: row.cashier.name,
    items: row.items.map(item => ({ id: item.productId, name: item.nameSnapshot, sku: item.skuSnapshot, quantity: Number(item.quantity), price: Number(item.unitPrice), category: item.categorySnapshot ?? undefined })),
  }
}

async function loadOrders(storeId: string) {
  return getPrismaClient().sale.findMany({
    where: { storeId, orderType: { in: ['POS', 'TOSCO'] }, cancellation: null, items: { some: { categorySnapshot: TOSCO_CATEGORY } } },
    orderBy: { soldAt: 'desc' },
    take: 200,
    select: orderSelect,
  })
}

export async function GET(): Promise<Response> {
  return handleApiRequest(async () => {
    const actor = await requirePermission(PERMISSIONS.ordersView)
    const orders = await loadOrders(actor.storeId)
    return apiSuccess({ sales: orders.map(toOrder) })
  })
}

export async function PATCH(request: Request): Promise<Response> {
  return handleApiRequest(async () => {
    assertSameOrigin(request)
    const actor = await requirePermission(PERMISSIONS.ordersUpdate)
    const input = await parseJsonBody(request, fulfillmentSchema)
    const order = await getPrismaClient().sale.findFirst({
      where: { storeId: actor.storeId, orderType: { in: ['POS', 'TOSCO'] }, invoiceNo: input.invoice, cancellation: null, items: { some: { categorySnapshot: TOSCO_CATEGORY } } },
      select: { id: true, fulfillmentStatus: true },
    })
    if (!order) throw new ApiError(404, 'ORDER_NOT_FOUND', 'Pesanan tidak ditemukan.')
    if (order.fulfillmentStatus === 'COMPLETED') throw new ApiError(409, 'ORDER_ALREADY_COMPLETED', 'Pesanan sudah selesai diproses.')
    const updated = await getPrismaClient().sale.update({
      where: { id: order.id },
      data: { fulfillmentStatus: input.status === 'completed' ? 'COMPLETED' : 'WAITING' },
      select: { invoiceNo: true, fulfillmentStatus: true },
    })
    return apiSuccess({ invoice: updated.invoiceNo, orderStatus: updated.fulfillmentStatus === 'COMPLETED' ? 'completed' : 'waiting' })
  })
}
