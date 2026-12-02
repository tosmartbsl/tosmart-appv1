import { cookies } from 'next/headers'
import { handleApiRequest, apiSuccess } from '@/lib/api/response'
import { assertSameOrigin } from '@/lib/auth/request'
import {
  hashSessionToken,
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
} from '@/lib/auth/server'
import { getPrismaClient } from '@/lib/db/prisma'

export async function POST(request: Request): Promise<Response> {
  return handleApiRequest(async () => {
    assertSameOrigin(request)
    const cookieStore = await cookies()
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value

    if (token) {
      await getPrismaClient().authSession.updateMany({
        where: { tokenHash: hashSessionToken(token), revokedAt: null },
        data: { revokedAt: new Date() },
      })
    }

    cookieStore.set(SESSION_COOKIE_NAME, '', sessionCookieOptions(0))
    return apiSuccess({ authenticated: false })
  })
}
