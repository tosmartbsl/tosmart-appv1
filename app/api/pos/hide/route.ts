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
    await prisma.$transaction([
      prisma.sale.update({
        where: { storeId_id: { storeId: actor.storeId, id: sale.id } },
        data: { hiddenAt },
      }),
      prisma.auditLog.create({
        data: {
          storeId: actor.storeId,
          actorUserId: actor.id,
          action: input.hidden ? 'POS_SALE_HIDDEN' : 'POS_SALE_RESTORED',
          entityType: 'SALE',
          entityId: sale.invoiceNo,
          beforeData: { hiddenAt: sale.hiddenAt?.toISOString() ?? null },
          afterData: { hiddenAt: hiddenAt?.toISOString() ?? null },
        },
      }),
    ])

    return apiSuccess({ invoice: sale.invoiceNo, hidden: input.hidden })
  })
}
