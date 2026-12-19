import { forwardWellKnownToBetterAuth } from '@/lib/mcp/auth'

function rewriteOpenIdConfigRequest(request: Request): Request {
  const url = new URL(request.url)
  url.pathname = '/api/auth/.well-known/openid-configuration'
  return new Request(url.toString(), {
    method: request.method,
    headers: request.headers,
  })
}

export async function GET(request: Request) {
  return forwardWellKnownToBetterAuth(rewriteOpenIdConfigRequest(request))
}

export async function HEAD(request: Request) {
  return forwardWellKnownToBetterAuth(rewriteOpenIdConfigRequest(request))
}
