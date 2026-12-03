import assert from 'node:assert/strict'
import { test } from 'node:test'
import { apiErrorResponse } from '../../lib/api/response'
import { loginFailure } from '../../lib/auth/login-errors'

test('invalid credentials and rate limiting use identical generic error details', async () => {
  const invalidResponse = apiErrorResponse(loginFailure(401))
  const limitedResponse = apiErrorResponse(loginFailure(429))
  const invalidBody = await invalidResponse.json()
  const limitedBody = await limitedResponse.json()

  assert.equal(invalidBody.error.code, limitedBody.error.code)
  assert.equal(invalidBody.error.message, limitedBody.error.message)
  assert.equal(invalidBody.error.message.includes('owner@example.com'), false)
  assert.equal(invalidBody.error.message.includes('TOKO01'), false)
  assert.equal(invalidResponse.status, 401)
  assert.equal(limitedResponse.status, 429)
})
