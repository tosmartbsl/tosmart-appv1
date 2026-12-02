import { ApiError } from '@/lib/api/errors'

export const LOGIN_FAILURE_MESSAGE = 'Kode toko, email, atau kata sandi tidak sesuai.'

export function loginFailure(status = 401): ApiError {
  return new ApiError(status, 'INVALID_CREDENTIALS', LOGIN_FAILURE_MESSAGE)
}
