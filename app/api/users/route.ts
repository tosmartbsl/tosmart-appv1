import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { createServerSupabaseClient } from '@/lib/supabase/server'

const allowedRoles = ['Super Admin', 'Admin', 'Manajer', 'Kasir', 'Barista'] as const

type AccountRole = (typeof allowedRoles)[number]

function getAdminClient() {
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!serviceRoleKey) throw new Error('Supabase server configuration is unavailable.')
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

async function authorizeUserManagement() {
  const supabase = await createServerSupabaseClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) return { error: NextResponse.json({ error: 'Silakan masuk kembali.' }, { status: 401 }) }

  const { data: allowed, error } = await supabase.rpc('can_access', {
    p_feature: 'users',
    p_required: 'all',
  })
  if (error || !allowed) return { error: NextResponse.json({ error: 'Akses khusus Super Admin.' }, { status: 403 }) }
  return { supabase, user }
}

export async function GET() {
  const authorization = await authorizeUserManagement()
  if ('error' in authorization) return authorization.error

  const { data, error } = await authorization.supabase
    .from('profiles')
    .select('user_id, email, full_name, role, is_active, created_at')
    .order('created_at', { ascending: true })

  if (error) return NextResponse.json({ error: 'Daftar pengguna tidak dapat dimuat.' }, { status: 500 })
  return NextResponse.json({ accounts: data }, { headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(request: NextRequest) {
  const authorization = await authorizeUserManagement()
  if ('error' in authorization) return authorization.error

  const payload = await request.json().catch(() => null)
  const name = typeof payload?.name === 'string' ? payload.name.trim() : ''
  const email = typeof payload?.email === 'string' ? payload.email.trim().toLowerCase() : ''
  const role = payload?.role as AccountRole
  if (name.length < 2 || name.length > 80 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !allowedRoles.includes(role)) {
    return NextResponse.json({ error: 'Nama, email, atau role tidak valid.' }, { status: 400 })
  }

  try {
    const admin = getAdminClient()
    const redirectUrl = new URL(process.env.NEXT_PUBLIC_DEV_SUPABASE_REDIRECT_URL || `${request.nextUrl.origin}/auth/callback`)
    redirectUrl.searchParams.set('next', '/login')
    const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
      data: { full_name: name },
      redirectTo: redirectUrl.toString(),
    })
    if (error || !data.user) return NextResponse.json({ error: 'Undangan tidak dapat dikirim. Periksa email yang dimasukkan.' }, { status: 400 })

    const { error: profileError } = await admin.from('profiles')
      .update({ full_name: name, role, is_active: true })
      .eq('user_id', data.user.id)
    if (profileError) return NextResponse.json({ error: 'Undangan terkirim, tetapi role akun belum tersimpan. Hubungi administrator.' }, { status: 500 })
    return NextResponse.json({ invited: true }, { status: 201 })
  } catch {
    return NextResponse.json({ error: 'Layanan undangan belum tersedia.' }, { status: 503 })
  }
}

export async function PATCH(request: NextRequest) {
  const authorization = await authorizeUserManagement()
  if ('error' in authorization) return authorization.error

  const payload = await request.json().catch(() => null)
  const userId = typeof payload?.userId === 'string' ? payload.userId : ''
  const role = payload?.role as AccountRole | undefined
  const isActive = typeof payload?.isActive === 'boolean' ? payload.isActive : undefined
  if (!userId || userId === authorization.user.id || (role && !allowedRoles.includes(role)) || isActive === undefined && !role) {
    return NextResponse.json({ error: 'Perubahan akun tidak valid.' }, { status: 400 })
  }

  try {
    const changes: { role?: AccountRole; is_active?: boolean } = {}
    if (role) changes.role = role
    if (isActive !== undefined) changes.is_active = isActive
    const { error } = await getAdminClient().from('profiles').update(changes).eq('user_id', userId)
    if (error) return NextResponse.json({ error: 'Perubahan akun tidak dapat disimpan.' }, { status: 500 })
    return NextResponse.json({ updated: true })
  } catch {
    return NextResponse.json({ error: 'Layanan pengguna belum tersedia.' }, { status: 503 })
  }
}

export async function DELETE(request: NextRequest) {
  const authorization = await authorizeUserManagement()
  if ('error' in authorization) return authorization.error

  const userId = request.nextUrl.searchParams.get('userId')
  if (!userId || userId === authorization.user.id) return NextResponse.json({ error: 'Akun yang sedang dipakai tidak dapat dihapus.' }, { status: 400 })

  try {
    const { error } = await getAdminClient().auth.admin.deleteUser(userId)
    if (error) return NextResponse.json({ error: 'Akun tidak dapat dihapus.' }, { status: 500 })
    return NextResponse.json({ deleted: true })
  } catch {
    return NextResponse.json({ error: 'Layanan pengguna belum tersedia.' }, { status: 503 })
  }
}
