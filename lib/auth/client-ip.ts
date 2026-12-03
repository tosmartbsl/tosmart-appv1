import { isIP } from 'node:net'

export function getTrustedClientIp(request: Request): string | null {
  const forwardedFor = request.headers.get('x-vercel-forwarded-for')
  const clientIp = forwardedFor?.split(',')[0]?.trim()

  return clientIp && isIP(clientIp) ? clientIp : null
}
