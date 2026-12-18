# MCP para o Muse — checklist de autenticação

Atualização à resposta de 17/12/2026, conferida na especificação MCP **2026-07-28**.

## O ajuste importante

Na resposta anterior eu sugeri Dynamic Client Registration (DCR) como caminho sem fricção. Isso continua funcionando para compatibilidade, mas **não deve ser a única aposta para uma implementação nova**:

- A especificação MCP 2026-07-28 **depreca DCR em favor de Client ID Metadata Documents (CIMD)**. DCR segue disponível para authorization servers que ainda não suportam CIMD.
- Authorization servers devem retornar `iss` na resposta de autorização (RFC 9207), e o cliente deve validá-lo antes de trocar o código por token. Isso fecha um ataque de mix-up entre authorization servers.
- As credenciais do cliente ficam vinculadas ao issuer que as emitiu; não reutilize credencial de um authorization server em outro.

Fonte oficial: https://blog.modelcontextprotocol.io/posts/2026-07-28/
Guia oficial: https://modelcontextprotocol.io/docs/draft/tutorials/security/authorization

## Para conectar especificamente ao Muse hoje

Não faça CIMD-only ainda sem testar o cliente que vai conectar. O fluxo de conector customizado do Muse trabalha com:

1. **API key** em header — caminho pragmático se o MCP é só seu; ou
2. **OAuth 2.0 Authorization Code**, com `registration_url` quando o provedor suporta DCR, e com o `resource` canônico do MCP informado na conexão.

Ou seja, na prática: se for multiusuário, implemente OAuth direito, mantenha DCR ou client pré-registrado para compatibilidade com o Muse, e deixe CIMD como evolução — não como requisito para a primeira conexão funcionar.

## Testes mínimos do lado do servidor

Antes de considerar a autenticação pronta, estes casos precisam passar:

- [ ] Sem token → `401` com `WWW-Authenticate` apontando para o Protected Resource Metadata (RFC 9728)
- [ ] Token expirado, assinatura inválida ou `iss` inesperado → `401`
- [ ] Token válido, mas com `aud` diferente do URI canônico do MCP → `401` (nunca aceite token emitido para outra API)
- [ ] Token válido sem o escopo da tool → `403` com `insufficient_scope`
- [ ] `user_id`/tenant derivado de `sub` e claims validadas — nunca de argumento passado pelo modelo
- [ ] Token apenas no header `Authorization: Bearer …`, nunca em query string, e nunca logado
- [ ] Token do cliente **não** repassado para APIs downstream (use credencial própria ou token exchange)
- [ ] Se houver API key: ≥32 bytes aleatórios, só o hash guardado, comparação em tempo constante, revogação/rotação e rate limit
- [ ] Authorization server retorna `iss` (RFC 9207) e o fluxo valida esse valor antes do token exchange
- [ ] Registro de cliente: DCR/pré-registrado funcionando hoje; CIMD no roadmap, sem quebrar quem já conecta

## Decisão que falta

O desenho muda conforme o público:

- **Só você:** API key bem feita resolve, com o middleware de validação isolado para trocar depois.
- **Vários usuários:** OAuth 2.1 com seu MCP como resource server, escopos por capacidade e os testes acima como critério de aceite.
