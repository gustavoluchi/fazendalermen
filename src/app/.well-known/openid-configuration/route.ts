import { forwardWellKnownToBetterAuth } from '@/lib/mcp/auth'

export async function GET(request: Request) {
  return forwardWellKnownToBetterAuth(request)
}

export async function HEAD(request: Request) {
  return forwardWellKnownToBetterAuth(request)
}
