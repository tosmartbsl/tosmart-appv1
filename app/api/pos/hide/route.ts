import { z } from 'zod'
import { ApiError } from '@/lib/api/errors'
import { apiSuccess, handleApiRequest } from '@/lib/api/response'
import { parseJsonBody } from '@/lib/api/validation'
import { assertSameOrigin } from '@/lib/auth/request'
import { requireSuperAdmin } from '@/lib/auth/permissions'
import { getPrismaClient } from '@/lib/db/prisma'

const schema = z.object({
  invoice: z.string().trim().min(1).max(100),
  hidden: z.boolean(),
})

export async function POST(request: Request): Promise<Response> {
  return handleApiRequest(async () => {
    assertSameOrigin(request)
    const actor = await requireSuperAdmin()
    const input = await parseJsonBody(request, schema)
    const prisma = getPrismaClient()

    const sale = await prisma.sale.findFirst({
      where: { storeId: actor.storeId, invoiceNo: input.invoice, orderType: { in: ['POS', 'TOSCO'] } },
      select: { id: true, invoiceNo: true, hiddenAt: true },
    })
    if (!sale) throw new ApiError(404, 'POS_SALE_NOT_FOUND', 'Transaksi POS tidak ditemukan.')

    const hiddenAt = input.hidden ? (sale.hiddenAt ?? new Date()) : null
    const updated = await prisma.sale.updateMany({
      where: { storeId: actor.storeId, id: sale.id, orderType: { in: ['POS', 'TOSCO'] } },
      data: { hiddenAt },
    })
    if (updated.count !== 1) {
      throw new ApiError(404, 'POS_SALE_NOT_FOUND', 'Transaksi POS tidak ditemukan.')
    }

    // Visibility changes must not be blocked by an audit-log write failure.
    // Keep attempting the audit record and emit server diagnostics if it fails.
    try {
      await prisma.auditLog.create({
        data: {
          storeId: actor.storeId,
          actorUserId: actor.id,
          action: input.hidden ? 'POS_SALE_HIDDEN' : 'POS_SALE_RESTORED',
          entityType: 'SALE',
          entityId: sale.invoiceNo,
          beforeData: { hiddenAt: sale.hiddenAt?.toISOString() ?? null },
          afterData: { hiddenAt: hiddenAt?.toISOString() ?? null },
        },
      })
    } catch (error) {
      console.error('[pos/hide] Visibility changed but audit log write failed', {
        invoice: sale.invoiceNo,
        action: input.hidden ? 'hide' : 'restore',
        errorName: error instanceof Error ? error.name : typeof error,
        errorCode: error && typeof error === 'object' && 'code' in error ? String(error.code) : undefined,
        errorMessage: error instanceof Error ? error.message : String(error),
      })
    }

    return apiSuccess({ invoice: sale.invoiceNo, hidden: input.hidden })
  })
}
