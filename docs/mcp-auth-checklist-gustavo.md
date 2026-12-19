# MCP para o Muse — checklist de autenticação

Atualização de 18/12/2026 (especificação MCP **2026-07-28**).

## Status antes de liberar para outros admins

- [x] `client_secret` anterior rotacionado pelo proprietário (confirmado em 18/12/2026).
- [x] Rotas de descoberta RFC 8414 (`/.well-known/oauth-authorization-server/api/auth`) e OIDC (`/.well-known/openid-configuration/api/auth`) adicionadas e testadas em integração.
- [x] Protected Resource Metadata (`/.well-known/oauth-protected-resource`) aponta para `https://fazendalermen.com.br/api/auth`.
- [x] DCR desligado por padrão (`MCP_ALLOW_DCR !== 'true'`); CIMD anunciado (`client_id_metadata_document_supported: true`).
- [x] Sem token → `401` com `WWW-Authenticate` apontando para o Protected Resource Metadata (RFC 9728).
- [x] Token expirado, assinatura inválida, `iss` inesperado ou `aud` diferente do URI canônico → `401`.
- [x] Token somente leitura (`mcp:read offline_access`) permite leitura e bloqueia escrita no servidor com `insufficient_scope`.
- [x] Conta não-admin recebe `403` no consentimento e no endpoint `/api/mcp`.
- [x] Grant `client_credentials` rejeitado pelo servidor para clientes registrados com `authorization_code` + `refresh_token`.
- [x] Revogação imediata: remover o papel `admin` faz a próxima chamada retornar `403`.
- [x] Auditoria estruturada por `adminId` (`sub`) em `update_order_status` e ferramentas de escrita.
- [x] Token apenas no header `Authorization: Bearer …`, nunca em query string.
- [x] Rate limit por IP (não autenticado) e por admin autenticado com `429` + `Retry-After`.

## Onboarding de cada admin (sem credenciais neste documento)

1. Cada administrador deve criar ou usar a **própria** conta em `https://fazendalermen.com.br/entrar` (nunca compartilhar conta).
2. No Muse do administrador, adicionar conector privado:
   - Nome: `Fazenda Lermen Admin`
   - MCP URL: `https://fazendalermen.com.br/api/mcp`
   - Resource: `https://fazendalermen.com.br/api/mcp`
   - Escopos conforme o papel:
     - Só leitura: `mcp:read offline_access`
     - Operação completa: `mcp:read products:write orders:approve offline_access`
3. Preferir **CIMD** (sem secret compartilhado) ou **um client pré-registrado por admin** (para revogação individual). Nunca enviar `client_id`/`client_secret` por chat, e-mail ou grupo de WhatsApp.
4. Fazer login com a conta admin individual e aprovar na tela de consentimento.
5. Primeiro teste sempre de leitura (`get_store_summary`, listagem de produtos ou pedidos).
6. Escrita apenas após confirmar produto/pedido e mudança exata antes de executar.
