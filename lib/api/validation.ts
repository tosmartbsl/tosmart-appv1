import { z } from 'zod'
import { ApiError } from './errors'

export async function parseJsonBody<TSchema extends z.ZodType>(
  request: Request,
  schema: TSchema,
): Promise<z.infer<TSchema>> {
  let body: unknown

  try {
    body = await request.json()
  } catch {
    throw new ApiError(400, 'INVALID_JSON', 'Request body must be valid JSON.')
  }

  const result = schema.safeParse(body)

  if (!result.success) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Request body failed validation.')
  }

  return result.data
}
