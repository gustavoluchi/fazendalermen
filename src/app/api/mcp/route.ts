import { requireMcpAdminAuth } from '@/lib/mcp/auth'

const handleMcpPost = requireMcpAdminAuth(
  async (_request, { user, scopes }) => {
    return Response.json({
      jsonrpc: '2.0',
      result: {
        status: 'ok',
        server: 'fazenda-lermen-mcp',
        authenticatedUserId: user.id,
        scopes: Array.from(scopes),
      },
      id: null,
    })
  },
  {
    requiredScopes: ['mcp:read'],
    requireAdmin: true,
  },
)

export async function POST(request: Request) {
  return handleMcpPost(request)
}
