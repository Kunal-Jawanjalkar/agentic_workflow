import { isIP } from 'node:net'

export function isPrivateOrLoopbackHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '')
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true
  }

  const ipVersion = isIP(host)
  if (ipVersion === 4) {
    const parts = host.split('.').map(Number)
    const [a, b] = parts
    if (a === 127 || a === 10 || a === 0) {
      return true
    }
    if (a === 169 && b === 254) {
      return true
    }
    if (a === 192 && b === 168) {
      return true
    }
    if (a === 172 && b !== undefined && b >= 16 && b <= 31) {
      return true
    }
  }

  if (ipVersion === 6) {
    if (host === '::1' || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80')) {
      return true
    }
  }

  return false
}

export function validatePublicHttpUrl(rawUrl: string): URL {
  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  } catch {
    throw new Error('Invalid URL format')
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// and https:// URLs are allowed')
  }
  if (isPrivateOrLoopbackHost(parsed.hostname)) {
    throw new Error(`Blocked private or loopback host "${parsed.hostname}"`)
  }
  return parsed
}
