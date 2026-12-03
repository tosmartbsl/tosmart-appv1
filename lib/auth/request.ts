import { ApiError } from '@/lib/api/errors'

export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get('origin')

  if (!origin || origin !== new URL(request.url).origin) {
    throw new ApiError(403, 'INVALID_ORIGIN', 'Request origin is not allowed.')
  }
}
