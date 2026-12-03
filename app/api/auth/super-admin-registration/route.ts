import { timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { ApiError } from '@/lib/api/errors'
import { apiSuccess, handleApiRequest } from '@/lib/api/response'
import { parseJsonBody } from '@/lib/api/validation'
import { assertSameOrigin } from '@/lib/auth/request'
import {
  provisionInitialSuperAdmin,
  SuperAdminProvisioningError,
} from '@/lib/auth/provision-super-admin'
import { getPrismaClient } from '@/lib/db/prisma'

const registrationSchema = z.object({
  setupToken: z.string().min(1).max(1024),
  storeCode: z.string().trim().min(1).max(40),
  storeName: z.string().trim().min(1).max(160),
  name: z.string().trim().min(1).max(180),
  email: z.string().trim().email().max(254),
  password: z.string().min(8).max(1024),
})

function getConfiguredSetupToken(): string | null {
  const token = process.env.SUPER_ADMIN_SETUP_TOKEN
  return token && Buffer.byteLength(token, 'utf8') >= 32 ? token : null
}

function matchesSetupToken(supplied: string, expected: string): boolean {
  const suppliedBytes = Buffer.from(supplied, 'utf8')
  const expectedBytes = Buffer.from(expected, 'utf8')
  return suppliedBytes.length === expectedBytes.length && timingSafeEqual(suppliedBytes, expectedBytes)
}

export async function GET(): Promise<Response> {
  return handleApiRequest(async () => {
    const setupToken = getConfiguredSetupToken()
    if (!setupToken) return apiSuccess({ available: false, reason: 'setup_not_configured' })

    const prisma = getPrismaClient()
    const role = await prisma.role.findUnique({
      where: { code: 'SUPER_ADMIN' },
      select: { id: true },
    })
    const existingAssignment = role
      ? await prisma.userRole.findFirst({ where: { roleId: role.id }, select: { id: true } })
      : null
    if (existingAssignment) return apiSuccess({ available: false, reason: 'already_registered' })

    const permissionCount = await prisma.permission.count()
    if (permissionCount === 0) return apiSuccess({ available: false, reason: 'catalog_not_ready' })

    return apiSuccess({ available: true, reason: 'ready' })
  })
}

export async function POST(request: Request): Promise<Response> {
  return handleApiRequest(async () => {
    assertSameOrigin(request)
    const input = await parseJsonBody(request, registrationSchema)
    const expectedToken = getConfiguredSetupToken()
    if (!expectedToken) {
      throw new ApiError(503, 'SETUP_UNAVAILABLE', 'Pendaftaran awal belum dikonfigurasi.')
    }
    if (!matchesSetupToken(input.setupToken, expectedToken)) {
      throw new ApiError(403, 'INVALID_SETUP_TOKEN', 'Token penyiapan tidak valid.')
    }

    const prisma = getPrismaClient()
    try {
      await provisionInitialSuperAdmin(prisma, input)
    } catch (error) {
      if (!(error instanceof SuperAdminProvisioningError)) throw error
      if (error.message.includes('already been provisioned')) {
        throw new ApiError(409, 'REGISTRATION_CLOSED', 'Pendaftaran Super Admin pertama sudah ditutup.')
      }
      if (error.message.includes('store code is invalid')) {
        throw new ApiError(400, 'INVALID_STORE', 'Kode toko tidak tersedia atau tidak aktif.')
      }
      if (error.message.includes('already uses this email')) {
        throw new ApiError(409, 'EMAIL_IN_USE', 'Email tersebut sudah terdaftar untuk toko ini.')
      }
      if (error.message.includes('permission catalog')) {
        throw new ApiError(503, 'SETUP_NOT_READY', 'Katalog akses belum siap. Coba lagi setelah database disiapkan.')
      }
      throw new ApiError(503, 'SETUP_NOT_READY', 'Penyiapan Super Admin belum dapat diselesaikan.')
    }

    return apiSuccess({ registered: true }, 201)
  })
}
