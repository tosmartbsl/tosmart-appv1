import { randomUUID } from 'node:crypto'
import { ApiError } from './errors'

const noStoreHeaders = { 'Cache-Control': 'no-store' }

export function apiSuccess<T>(data: T, status = 200): Response {
  return Response.json({ ok: true, data }, { status, headers: noStoreHeaders })
}

function getPrismaErrorCode(error: unknown): string | null {
  if (!error || typeof error !== 'object' || !('code' in error)) return null
  const code = (error as { code?: unknown }).code
  return typeof code === 'string' ? code : null
}

export function apiErrorResponse(error: unknown): Response {
  const requestId = randomUUID()
  const isExpectedError = error instanceof ApiError
  const prismaCode = getPrismaErrorCode(error)

  if (!isExpectedError) {
    console.error('[api] Unhandled request error', {
      requestId,
      name: error instanceof Error ? error.name : typeof error,
      code: prismaCode,
      message: error instanceof Error ? error.message : undefined,
      stack: error instanceof Error ? error.stack : undefined,
    })
  }

  let status = isExpectedError ? error.status : 500
  let code = isExpectedError ? error.code : 'INTERNAL_SERVER_ERROR'
  let message = isExpectedError ? error.message : 'Terjadi kesalahan server. Coba lagi; jika berulang, hubungi administrator dengan ID laporan ini.'

  if (!isExpectedError && prismaCode === 'P2003') {
    status = 409
    code = 'RELATED_RECORD_EXISTS'
    message = 'Data masih terhubung dengan catatan lain. Penghapusan dibatalkan agar relasi data tetap aman.'
  } else if (!isExpectedError && prismaCode === 'P2025') {
    status = 404
    code = 'RECORD_NOT_FOUND'
    message = 'Data yang akan dihapus sudah tidak ditemukan. Muat ulang daftar dan coba lagi.'
  } else if (!isExpectedError && prismaCode === 'P2034') {
    status = 409
    code = 'TRANSACTION_CONFLICT'
    message = 'Data berubah bersamaan dengan proses ini. Muat ulang daftar lalu coba lagi.'
  } else if (!isExpectedError && prismaCode === 'P2002') {
    status = 409
    code = 'UNIQUE_CONSTRAINT_CONFLICT'
    message = 'Terjadi konflik data unik. Muat ulang data dan coba lagi.'
  }

  return Response.json(
    { ok: false, error: { code, message, requestId } },
    { status, headers: noStoreHeaders },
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
