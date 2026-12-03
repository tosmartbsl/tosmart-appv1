import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'

const SCRYPT_COST = 16_384
const SCRYPT_BLOCK_SIZE = 8
const SCRYPT_PARALLELISM = 1
const KEY_LENGTH = 64
const SALT_LENGTH = 16
const MAX_MEMORY = 64 * 1024 * 1024

function deriveKey(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(
      password,
      salt,
      KEY_LENGTH,
      {
        N: SCRYPT_COST,
        r: SCRYPT_BLOCK_SIZE,
        p: SCRYPT_PARALLELISM,
        maxmem: MAX_MEMORY,
      },
      (error, key) => {
        if (error) reject(error)
        else resolve(key as Buffer)
      },
    )
  })
}

export async function hashPassword(password: string): Promise<string> {
  if (password.length < 8 || password.length > 1024) {
    throw new Error('Password must contain between 8 and 1024 characters.')
  }

  const salt = randomBytes(SALT_LENGTH)
  const key = await deriveKey(password, salt)

  return [
    'scrypt',
    SCRYPT_COST,
    SCRYPT_BLOCK_SIZE,
    SCRYPT_PARALLELISM,
    salt.toString('base64url'),
    key.toString('base64url'),
  ].join('$')
}

export async function verifyPassword(
  password: string,
  encodedHash: string,
): Promise<boolean> {
  const [algorithm, cost, blockSize, parallelism, encodedSalt, encodedKey, extra] =
    encodedHash.split('$')

  if (
    algorithm !== 'scrypt' ||
    Number(cost) !== SCRYPT_COST ||
    Number(blockSize) !== SCRYPT_BLOCK_SIZE ||
    Number(parallelism) !== SCRYPT_PARALLELISM ||
    !encodedSalt ||
    !encodedKey ||
    extra !== undefined
  ) {
    return false
  }

  try {
    const salt = Buffer.from(encodedSalt, 'base64url')
    const expectedKey = Buffer.from(encodedKey, 'base64url')
    if (salt.length !== SALT_LENGTH || expectedKey.length !== KEY_LENGTH) return false

    const actualKey = await deriveKey(password, salt)
    return timingSafeEqual(actualKey, expectedKey)
  } catch {
    return false
  }
}
