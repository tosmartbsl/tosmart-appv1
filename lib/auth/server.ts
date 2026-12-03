import 'server-only'
import { createHash, randomBytes } from 'node:crypto'
import { cookies } from 'next/headers'
import { getPrismaClient } from '@/lib/db/prisma'
import type { AuthSessionView, SessionUser } from './types'

export const SESSION_COOKIE_NAME = '__Host-tosmart.session'
export const SHORT_SESSION_SECONDS = 60 * 60 * 24
export const REMEMBERED_SESSION_SECONDS = 60 * 60 * 24 * 30

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export function createSessionToken(): string {
  return randomBytes(32).toString('base64url')
}

export function sessionCookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: true,
    sameSite: process.env.NODE_ENV === 'development' ? ('none' as const) : ('lax' as const),
    path: '/',
    maxAge,
  }
}

export async function getSessionForToken(token: string): Promise<AuthSessionView | null> {
  const session = await getPrismaClient().authSession.findUnique({
    where: { tokenHash: hashSessionToken(token) },
    select: {
      expiresAt: true,
      revokedAt: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          isActive: true,
          storeId: true,
          store: { select: { code: true, name: true, isActive: true } },
          roleAssignments: {
            where: { revokedAt: null },
            orderBy: { assignedAt: 'asc' },
            select: { role: { select: { name: true } } },
          },
        },
      },
    },
  })

  if (
    !session ||
    session.revokedAt ||
    session.expiresAt <= new Date() ||
    !session.user.isActive ||
    !session.user.store.isActive
  ) {
    return null
  }

  const user: SessionUser = {
    id: session.user.id,
    name: session.user.name,
    email: session.user.email,
    role: session.user.roleAssignments[0]?.role.name ?? 'Pengguna',
    storeId: session.user.storeId,
    storeCode: session.user.store.code,
    storeName: session.user.store.name,
  }

  return { user, expiresAt: session.expiresAt.toISOString() }
}

export async function getCurrentSession(): Promise<AuthSessionView | null> {
  const token = (await cookies()).get(SESSION_COOKIE_NAME)?.value
  if (!token) return null
  return getSessionForToken(token)
}
