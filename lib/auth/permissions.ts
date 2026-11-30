export type AppFeature =
  | 'dashboard'
  | 'pos'
  | 'orders'
  | 'inventory'
  | 'catalog'
  | 'purchases'
  | 'reports'
  | 'users'
  | 'customers'
  | 'employees'
  | 'finance'
  | 'sales'

export type AccessLevel = 'search' | 'view' | 'all'

type Role = 'Super Admin' | 'Admin' | 'Kasir' | 'Barista' | 'Manajer'

const roleAccess: Record<Role, Partial<Record<AppFeature, AccessLevel>>> = {
  'Super Admin': {
    dashboard: 'all', pos: 'all', orders: 'all', inventory: 'all', catalog: 'all',
    purchases: 'all', reports: 'all', users: 'all', customers: 'all', employees: 'all',
    finance: 'all', sales: 'all',
  },
  Admin: { dashboard: 'view', pos: 'search', orders: 'search', inventory: 'all', catalog: 'all', purchases: 'all', reports: 'all' },
  Kasir: { dashboard: 'view', pos: 'all', orders: 'view', inventory: 'view', catalog: 'view' },
  Barista: { orders: 'all' },
  Manajer: { dashboard: 'view', pos: 'view', orders: 'view', inventory: 'view', purchases: 'view', reports: 'all' },
}

export function hasFeatureAccess(role: string, feature: AppFeature, required: AccessLevel = 'view') {
  const level = roleAccess[role as Role]?.[feature]
  if (!level) return false
  if (required === 'all') return level === 'all'
  return true
}

export function featureForPath(pathname: string): AppFeature | null {
  if (pathname === '/dashboard') return 'dashboard'
  if (pathname === '/pos') return 'pos'
  if (pathname === '/orders') return 'orders'
  if (pathname.startsWith('/inventory')) return 'inventory'
  if (pathname === '/catalog' || pathname === '/products') return 'catalog'
  if (pathname.startsWith('/purchases')) return 'purchases'
  if (pathname === '/reports') return 'reports'
  if (pathname === '/users') return 'users'
  if (pathname === '/customers') return 'customers'
  if (pathname === '/employees') return 'employees'
  if (pathname === '/finance') return 'finance'
  if (pathname.startsWith('/sales')) return 'sales'
  return null
}
