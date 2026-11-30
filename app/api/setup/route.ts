import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

export const dynamic = 'force-dynamic'

function getAdminClient() {
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!serviceRoleKey) throw new Error('Supabase server configuration is unavailable.')
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

export async function GET() {
  try {
    const admin = getAdminClient()
    const { count, error } = await admin.from('profiles').select('user_id', { count: 'exact', head: true })
    if (error) throw error
    return NextResponse.json({ available: count === 0 }, { headers: { 'Cache-Control': 'no-store' } })
  } catch {
    return NextResponse.json({ error: 'Status penyiapan akun tidak dapat diperiksa.' }, { status: 503 })
  }
}

export async function POST(request: NextRequest) {
  const payload = await request.json().catch(() => null)
  const name = typeof payload?.name === 'string' ? payload.name.trim() : ''
  const email = typeof payload?.email === 'string' ? payload.email.trim().toLowerCase() : ''
  const password = typeof payload?.password === 'string' ? payload.password : ''

  if (name.length < 2 || name.length > 80 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 12 || password.length > 128) {
    return NextResponse.json({ error: 'Nama, email, atau kata sandi tidak memenuhi ketentuan.' }, { status: 400 })
  }

  try {
    const admin = getAdminClient()
    const { count, error: countError } = await admin.from('profiles').select('user_id', { count: 'exact', head: true })
    if (countError) throw countError
    if (count !== 0) return NextResponse.json({ error: 'Penyiapan awal sudah selesai. Minta undangan kepada administrator.' }, { status: 409 })

    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: name },
    })
    if (error || !data.user) return NextResponse.json({ error: 'Akun tidak dapat dibuat. Periksa email atau coba kembali.' }, { status: 400 })

    return NextResponse.json({ created: true }, { status: 201, headers: { 'Cache-Control': 'no-store' } })
  } catch {
    return NextResponse.json({ error: 'Layanan penyiapan akun belum tersedia.' }, { status: 503 })
  }
}
