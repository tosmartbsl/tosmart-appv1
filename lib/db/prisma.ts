import 'server-only'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@/generated/prisma/client'
import { getRuntimeDatabaseUrl } from './environment'

const globalForPrisma = globalThis as typeof globalThis & {
  tosmartPrisma?: PrismaClient
}

function createPrismaClient(): PrismaClient {
  const connectionString = getRuntimeDatabaseUrl()
  const adapter = new PrismaPg({ connectionString, max: 5 })
  return new PrismaClient({ adapter })
}

export function getPrismaClient(): PrismaClient {
  return (globalForPrisma.tosmartPrisma ??= createPrismaClient())
}
