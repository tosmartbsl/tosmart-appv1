import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getTrustedClientIp } from '../../lib/auth/client-ip'

test('uses only the trusted Vercel client IP header', () => {
  const request = new Request('https://tosmart.example/api/auth/login', {
    headers: {
      'x-vercel-forwarded-for': '203.0.113.8, 10.0.0.2',
      'x-forwarded-for': '198.51.100.99',
      'x-real-ip': '198.51.100.100',
    },
  })

  assert.equal(getTrustedClientIp(request), '203.0.113.8')
})

test('does not trust client-controlled fallback headers', () => {
  const request = new Request('https://tosmart.example/api/auth/login', {
    headers: {
      'x-forwarded-for': '203.0.113.8',
      'x-real-ip': '203.0.113.9',
    },
  })

  assert.equal(getTrustedClientIp(request), null)
})

test('rejects invalid trusted IP values', () => {
  const request = new Request('https://tosmart.example/api/auth/login', {
    headers: { 'x-vercel-forwarded-for': 'attacker-controlled' },
  })

  assert.equal(getTrustedClientIp(request), null)
})
