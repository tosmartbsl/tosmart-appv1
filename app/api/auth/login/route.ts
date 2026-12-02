import { cookies } from 'next/headers'
import { z } from 'zod'
import { ApiError } from '@/lib/api/errors'
import { handleApiRequest, apiSuccess } from '@/lib/api/response'
import { parseJsonBody } from '@/lib/api/validation'
import { assertSameOrigin } from '@/lib/auth/request'
import {
  createSessionToken,
  hashSessionToken,
  REMEMBERED_SESSION_SECONDS,
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
  SHORT_SESSION_SECONDS,
} from '@/lib/auth/server'
import { verifyPassword } from '@/lib/auth/password'
import { getPrismaClient } from '@/lib/db/prisma'

const loginSchema = z.object({
  storeCode: z.string().trim().min(1).max(40).transform((value) => value.toUpperCase()),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  password: z.string().min(1).max(1024),
  rememberMe: z.boolean().default(false),
})

function invalidCredentials(): ApiError {
  return new ApiError(401, 'INVALID_CREDENTIALS', 'Kode toko, email, atau kata sandi tidak sesuai.')
}

export async function POST(request: Request): Promise<Response> {
  return handleApiRequest(async () => {
    assertSameOrigin(request)
    const input = await parseJsonBody(request, loginSchema)
    const prisma = getPrismaClient()
    const store = await prisma.store.findUnique({
      where: { code: input.storeCode },
      select: { id: true, isActive: true },
    })

    if (!store?.isActive) throw invalidCredentials()

    const user = await prisma.user.findUnique({
      where: { storeId_email: { storeId: store.id, email: input.email } },
      select: {
        id: true,
        storeId: true,
        name: true,
        email: true,
        passwordHash: true,
        isActive: true,
      },
    })

    if (!user?.isActive || !(await verifyPassword(input.password, user.passwordHash))) {
      throw invalidCredentials()
    }

    const maxAge = input.rememberMe
      ? REMEMBERED_SESSION_SECONDS
      : SHORT_SESSION_SECONDS
    const token = createSessionToken()
    const expiresAt = new Date(Date.now() + maxAge * 1000)
    const userAgent = request.headers.get('user-agent')?.slice(0, 160)

    await prisma.$transaction([
      prisma.authSession.create({
        data: {
          storeId: user.storeId,
          userId: user.id,
          tokenHash: hashSessionToken(token),
          expiresAt,
          deviceLabel: userAgent,
        },
      }),
      prisma.user.update({
        where: { storeId_id: { storeId: user.storeId, id: user.id } },
        data: { lastLoginAt: new Date() },
      }),
    ])

    ;(await cookies()).set(SESSION_COOKIE_NAME, token, sessionCookieOptions(maxAge))

    return apiSuccess({ authenticated: true })
  })
}
