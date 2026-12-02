import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { getPrismaClient } from '../lib/db/prisma'
import {
  provisionInitialSuperAdmin,
  SuperAdminProvisioningError,
} from '../lib/auth/provision-super-admin'

function readFlag(name: string): string {
  const index = process.argv.indexOf(name)
  const value = index >= 0 ? process.argv[index + 1] : undefined
  if (!value || value.startsWith('--')) {
    throw new Error(`Required option: ${name}`)
  }
  return value
}

async function readHiddenPassword(): Promise<string> {
  if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== 'function') {
    throw new Error('Run this command from an interactive terminal to enter the password safely.')
  }

  process.stderr.write('Password (input hidden): ')
  process.stdin.setRawMode(true)
  process.stdin.resume()

  return new Promise((resolvePassword, reject) => {
    let password = ''
    const finish = (error?: Error) => {
      process.stdin.off('data', onData)
      process.stdin.setRawMode(false)
      process.stdin.pause()
      process.stderr.write('\n')
      if (error) reject(error)
      else resolvePassword(password)
    }
    const onData = (chunk: Buffer) => {
      for (const character of chunk.toString('utf8')) {
        if (character === '\u0003') {
          finish(new Error('Password input cancelled.'))
          return
        }
        if (character === '\r' || character === '\n') {
          finish()
          return
        }
        if (character === '\u007f' || character === '\b') {
          password = password.slice(0, -1)
        } else if (character >= ' ') {
          password += character
        }
      }
    }
    process.stdin.on('data', onData)
  })
}

export async function runSuperAdminProvisioningCli(): Promise<void> {
  let prisma: ReturnType<typeof getPrismaClient> | undefined
  try {
    const storeCode = readFlag('--store-code')
    const email = readFlag('--email')
    const password = await readHiddenPassword()
    prisma = getPrismaClient()
    await provisionInitialSuperAdmin(prisma, { storeCode, email, password })
    process.stdout.write('Initial Super Admin provisioned successfully.\n')
  } catch (error) {
    const message = error instanceof SuperAdminProvisioningError
      ? error.message
      : error instanceof Error && error.message.startsWith('Required option:')
        ? error.message
        : error instanceof Error && error.message.startsWith('Run this command')
          ? error.message
          : error instanceof Error && error.message === 'Password input cancelled.'
            ? error.message
            : 'Provisioning failed. Check the configured database and schema, then retry.'
    process.stderr.write(`${message}\n`)
    process.exitCode = 1
  } finally {
    if (prisma) await prisma.$disconnect()
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  void runSuperAdminProvisioningCli()
}
