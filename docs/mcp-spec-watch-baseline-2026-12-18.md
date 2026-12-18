# Vigilância da especificação MCP — linha de base (18/12/2026)

Primeira checagem feita em 18/12/2026, para mostrar como a vigilância funcionaria no seu servidor MCP.

## Estado atual

- Revisão vigente encontrada: **2026-07-28**, ainda a mais recente nas fontes checadas.
- **DCR depreciado** em favor de CIMD, mas mantido por compatibilidade por pelo menos 12 meses após a revisão — ou seja, remoção só a partir de **28/07/2027**. Você tem runway; não precisa migrar às pressas.
- `iss` (RFC 9207): hoje SHOULD no authorization server, MUST validar no cliente quando presente; a expectativa registrada é virar MUST numa revisão futura.
- CIMD ainda é Internet-Draft do IETF (`draft-ietf-oauth-client-id-metadata-document-03`, nov/2026), não RFC final.

Fontes checadas nesta rodada:
- https://getmcpauth.dev/docs/mcp-auth-spec-2026-07-28 (checada contra a spec em 16/12/2026)
- https://frontegg.com/guides/mcp-authorization (detalhes checados em 16/12/2026)
- https://aiengineeringreview.com/glossary/client-id-metadata-document

## O que eu vigiaria por você, se você aprovar

Uma checagem semanal (segunda de manhã, horário de São Paulo) só nestes pontos, e eu só te chamo se algo mudar de verdade:

1. Nova revisão da especificação MCP ou changelog oficial
2. Mudança no status de DCR/CIMD e no prazo de remoção do DCR
3. `iss` virando MUST, ou outra exigência nova de autorização
4. CIMD virando RFC ou mudando de versão de draft de forma incompatível
5. Suporte a CIMD no fluxo de conector customizado do Muse

Sem mudança = sem mensagem. Com mudança = resumo curto do que muda no seu servidor, não um dump de changelog.
