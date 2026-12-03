import { handleApiRequest, apiSuccess } from '@/lib/api/response'

export async function GET(): Promise<Response> {
  return handleApiRequest(async () =>
    apiSuccess({ status: 'ok', service: 'tosmart-api' }),
  )
}
