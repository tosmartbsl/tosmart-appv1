import assert from 'node:assert/strict'
import { test } from 'node:test'
import { assertSameOrigin } from '../../lib/auth/request'
import { hashPassword, verifyPassword } from '../../lib/auth/password'

test('password hashes use a salted, verifiable format', async () => {
  const firstHash = await hashPassword('a-strong-passphrase')
  const secondHash = await hashPassword('a-strong-passphrase')

  assert.notEqual(firstHash, secondHash)
  assert.equal(await verifyPassword('a-strong-passphrase', firstHash), true)
  assert.equal(await verifyPassword('incorrect-passphrase', firstHash), false)
  assert.equal(await verifyPassword('a-strong-passphrase', 'plaintext-password'), false)
})

test('password hashing rejects weak or oversized values', async () => {
  await assert.rejects(() => hashPassword('short'))
  await assert.rejects(() => hashPassword('x'.repeat(1025)))
})

test('state-changing auth requests require the same origin', () => {
  const sameOriginRequest = new Request('https://tosmart.example/api/auth/logout', {
    headers: { origin: 'https://tosmart.example' },
  })
  const crossOriginRequest = new Request('https://tosmart.example/api/auth/logout', {
    headers: { origin: 'https://attacker.example' },
  })

  assert.doesNotThrow(() => assertSameOrigin(sameOriginRequest))
  assert.throws(() => assertSameOrigin(crossOriginRequest), { code: 'INVALID_ORIGIN' })
})
