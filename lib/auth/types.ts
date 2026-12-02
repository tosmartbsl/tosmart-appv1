export type SessionUser = {
  id: string
  name: string
  email: string
  role: string
  storeId: string
  storeCode: string
  storeName: string
}

export type AuthSessionView = {
  user: SessionUser
  expiresAt: string
}
