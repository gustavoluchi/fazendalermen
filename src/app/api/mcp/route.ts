import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'

import { requireMcpAdminAuth } from '@/lib/mcp/auth'
import { createAdminMcpServer } from '@/lib/mcp/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function buildMethodNotAllowedResponse(): Response {
  return new Response(
    JSON.stringify({
      jsonrpc: '2.0',
      error: {
        code: -32000,
        message: 'Method not allowed. Use POST for stateless MCP requests.',
      },
      id: null,
    }),
    {
      status: 405,
      headers: {
        Allow: 'POST',
        'Content-Type': 'application/json',
      },
    },
  )
}

const handleMcpPost = requireMcpAdminAuth(
  async (request, context) => {
    const server = createAdminMcpServer(context)
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    })

    try {
      await server.connect(transport)
      return await transport.handleRequest(request)
    } finally {
      await transport.close().catch(() => {})
      await server.close().catch(() => {})
    }
  },
  {
    requiredScopes: ['mcp:read'],
    requireAdmin: true,
  },
)

const handleMcpMethodNotAllowed = requireMcpAdminAuth(async () => buildMethodNotAllowedResponse(), {
  requiredScopes: ['mcp:read'],
  requireAdmin: true,
})

export async function POST(request: Request) {
  return handleMcpPost(request)
}

export async function GET(request: Request) {
  return handleMcpMethodNotAllowed(request)
}

export async function DELETE(request: Request) {
  return handleMcpMethodNotAllowed(request)
}
