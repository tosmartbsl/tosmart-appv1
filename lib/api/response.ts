import { ApiError } from './errors'

const noStoreHeaders = { 'Cache-Control': 'no-store' }

export function apiSuccess<T>(data: T, status = 200): Response {
  return Response.json({ ok: true, data }, { status, headers: noStoreHeaders })
}

export function apiErrorResponse(error: unknown): Response {
  const isExpectedError = error instanceof ApiError

  if (!isExpectedError) {
    const diagnostic = error instanceof Error
      ? { name: error.name, code: 'code' in error && typeof error.code === 'string' ? error.code : undefined }
      : { name: typeof error }
    console.error('[api] Unhandled request error', diagnostic)
  }

  return Response.json(
    {
      ok: false,
      error: {
        code: isExpectedError ? error.code : 'INTERNAL_SERVER_ERROR',
        message: isExpectedError ? error.message : 'An unexpected error occurred.',
      },
    },
    {
      status: isExpectedError ? error.status : 500,
      headers: noStoreHeaders,
    },
  )
}

export async function handleApiRequest(
  handler: () => Response | Promise<Response>,
): Promise<Response> {
  try {
    return await handler()
  } catch (error) {
    return apiErrorResponse(error)
  }
}
