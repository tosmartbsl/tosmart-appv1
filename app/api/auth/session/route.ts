import { ApiError } from '@/lib/api/errors'
import { handleApiRequest, apiSuccess } from '@/lib/api/response'
import { getCurrentSession } from '@/lib/auth/server'

export async function GET(): Promise<Response> {
  return handleApiRequest(async () => {
    const session = await getCurrentSession()
    if (!session) throw new ApiError(401, 'UNAUTHENTICATED', 'Authentication is required.')
    return apiSuccess(session)
  })
}
