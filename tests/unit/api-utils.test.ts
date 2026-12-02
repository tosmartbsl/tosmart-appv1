import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { z } from 'zod'
import { handleApiRequest, apiSuccess } from '../../lib/api/response'
import { parseJsonBody } from '../../lib/api/validation'

const requestSchema = z.object({ name: z.string().min(1) })

describe('API utilities', () => {
  it('returns a no-store success envelope', async () => {
    const response = apiSuccess({ status: 'ok' })

    assert.equal(response.status, 200)
    assert.equal(response.headers.get('Cache-Control'), 'no-store')
    assert.deepEqual(await response.json(), {
      ok: true,
      data: { status: 'ok' },
    })
  })

  it('parses and validates JSON request bodies', async () => {
    const request = new Request('http://localhost/api/example', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Tosmart' }),
    })

    assert.deepEqual(await parseJsonBody(request, requestSchema), { name: 'Tosmart' })
  })

  it('returns a safe validation error for invalid request data', async () => {
    const response = await handleApiRequest(async () => {
      const request = new Request('http://localhost/api/example', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: '' }),
      })

      return apiSuccess(await parseJsonBody(request, requestSchema))
    })

    assert.equal(response.status, 400)
    assert.deepEqual(await response.json(), {
      ok: false,
      error: { code: 'VALIDATION_ERROR', message: 'Request body failed validation.' },
    })
  })

  it('returns a safe validation error for malformed JSON', async () => {
    const response = await handleApiRequest(async () => {
      const request = new Request('http://localhost/api/example', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{',
      })

      return apiSuccess(await parseJsonBody(request, requestSchema))
    })

    assert.equal(response.status, 400)
    assert.deepEqual(await response.json(), {
      ok: false,
      error: { code: 'INVALID_JSON', message: 'Request body must be valid JSON.' },
    })
  })

  it('does not expose unexpected error details', async () => {
    const response = await handleApiRequest(() => {
      throw new Error('sensitive internal detail')
    })
    const body = await response.json()

    assert.equal(response.status, 500)
    assert.deepEqual(body, {
      ok: false,
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'An unexpected error occurred.',
      },
    })
    assert.doesNotMatch(JSON.stringify(body), /sensitive internal detail/)
  })
})
