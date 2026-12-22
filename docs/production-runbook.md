# Runbook de Produção — Fazenda Lermen

Guia operacional para implantação, segurança inicial, backups, expiração de reservas e monitoramento em produção.

## 1. Inicialização segura (Administrador inicial & Seed)

Em `NODE_ENV=production`:

- O endpoint `POST /next/seed` fica **bloqueado (`403`)** por padrão. Só pode ser reativado temporariamente definindo `ALLOW_DESTRUCTIVE_SEED=true` (não recomendado em produção com dados reais).
- A promoção automática do primeiro usuário a administrador (`firstUserAdmin` / `ensureFirstUserIsAdmin`) fica **desativada** por padrão.

Para criar ou promover o primeiro administrador de forma controlada:

```bash
ADMIN_EMAIL="renato@fazendalermen.com.br" \
ADMIN_NAME="Renato Lermen" \
ADMIN_PASSWORD="<senha-forte-min-10-caracteres>" \
pnpm admin:create
```

Nunca salve senhas em arquivos do repositório ou envie credenciais por chat.

## 2. Implantação e migrações no Coolify

### Publicação da imagem ARM64

Em cada push para `main`, o workflow `CI` compila a imagem em paralelo com lint, geração dos tipos de rota, TypeScript, migrações de teste e testes de integração. Só publica no GHCR após a aprovação de todas as etapas. O identificador da imagem é `ghcr.io/gustavoluchi/fazendalermen:<SHA do commit>`. A variável do GitHub Actions `NEXT_PUBLIC_GA_MEASUREMENT_ID` permite alterar o valor usado na compilação.

O job `deploy` atualiza o arquivo `Dockerfile.coolify` da branch `deploy/production`. Essa branch contém apenas uma instrução `FROM` fixada pelo digest da imagem verificada. Mantenha o webhook do GitHub ativo, o build pack Dockerfile, o caminho `/Dockerfile.coolify` e o deploy automático dessa branch no Coolify. O host precisa de login em `ghcr.io` com `read:packages` para o usuário SSH do Coolify. Nenhuma credencial do Coolify é necessária no GitHub.

O sucesso do job indica que o GitHub atualizou a referência. Confira no Coolify se a nova versão recebeu tráfego e está saudável. Compare o label `org.opencontainers.image.revision` do contêiner com o SHA de `main`. Para reverter a imagem, restaure o Dockerfile da versão anterior em um novo commit na branch de produção após verificar a compatibilidade do banco. Em caso de indisponibilidade do registro, a branch `main` ainda permite compilação local no Coolify com TypeScript habilitado.

### Configuração do serviço

1. Configure as variáveis obrigatórias no serviço da aplicação:
   - `DATABASE_URL`
   - `PAYLOAD_SECRET`
   - `PREVIEW_SECRET`
   - `NEXT_PUBLIC_SERVER_URL=https://fazendalermen.com.br`
   - `PAYLOAD_PUBLIC_SERVER_URL=https://fazendalermen.com.br`
   - `MCP_RESOURCE_URL=https://fazendalermen.com.br/api/mcp`
   - `RESEND_API_KEY` (ou credenciais `SMTP_*`)
   - `OTEL_EXPORTER_OTLP_ENDPOINT` e `OTEL_EXPORTER_OTLP_HEADERS` (OpenObserve interno)
2. Garanta o volume persistente montado em `/app/public/media`.
3. O contêiner executa automaticamente `pnpm payload migrate` antes de subir o servidor Next.js (`Dockerfile.coolify`).
4. **Reversão (rollback)**: no Coolify, restaure o deployment anterior; se houver alteração de esquema incompatível, restaure o backup pré-deploy (seção 3).
5. **Homologação**: crie um serviço espelho no Coolify apontando para banco e volume próprios, com subdomínio separado e segredos independentes.

## 3. Backups criptografados e teste de restauração

### Agendamento diário (`cron`)

```bash
0 3 * * * DATABASE_URL="postgres://..." AGE_PUBLIC_KEY="age1..." BACKUP_RCLONE_REMOTE="remote:fazendalermen-backups" BACKUP_ALERT_WEBHOOK_URL="https://..." /app/scripts/backup-prod.sh >> /var/log/fazenda-backup.log 2>&1
```

O script gera um arquivo `.tar.gz.age` com dump do PostgreSQL (`pg_dump --format=custom`) + `public/media`, criptografado com `age`, envia para armazenamento externo se `BACKUP_RCLONE_REMOTE` estiver definido, e mantém 14 dias localmente (`BACKUP_RETENTION_DAYS`).

### Teste periódico de restauração

```bash
AGE_KEY_FILE=/caminho/seguro/recovery.key \
RESTORE_TEST_DATABASE_URL="postgres://.../restore_test" \
./scripts/restore-test.sh /caminho/fazendalermen-backup-YYYYMMDDTHHMMSSZ.tar.gz.age
```

## 4. Expiração automática de reservas

Execute periodicamente (ex.: a cada hora via cron):

```bash
0 * * * * DATABASE_URL="postgres://..." PAYLOAD_SECRET="..." pnpm orders:expire-reservations >> /var/log/fazenda-expire.log 2>&1
```

Ou chame `POST /api/orders/expire-reservations` autenticado como administrador. Pedidos em `pending`, `reserved` ou `awaiting_payment` com `depositPaid != true` e `reservationExpiresAt <= agora` são cancelados e têm o estoque devolvido automaticamente.

## 5. Monitoramento e alertas (OpenObserve)

A aplicação já emite traces, métricas e logs estruturados via OpenTelemetry (serviço `fazendalermen`).

Configure alertas no OpenObserve para:

- Taxa elevada de respostas HTTP `5xx` ou logs `level = error`.
- Falha no envio de e-mails de pedidos (`event = "order.email_failed"`).
- Acesso negado ou rate limit repetido no MCP (`event = "mcp.auth_denied"` / `"mcp.rate_limited"`).
- Espaço em disco da VPS > 80%.
- Saúde do PostgreSQL e disponibilidade HTTP (`/`, `/loja`).
- Falhas do script de backup (via `BACKUP_ALERT_WEBHOOK_URL`).

Acesso à interface do OpenObserve apenas por túnel SSH:

```bash
ssh -N -L 127.0.0.1:15080:127.0.0.1:5080 usuario@servidor
```

## 6. Resposta a incidentes

1. Verificar status dos contêineres (`app`, `postgres`, `fazenda-openobserve`) no Coolify.
2. Filtrar logs recentes por `level = error` e seguir o `trace_id` nos Traces.
3. Em caso de incidente de segurança/credencial exposta: rotacionar `PAYLOAD_SECRET` / `client_secret` / chaves SMTP ou Resend imediatamente e revogar sessões ou papel `admin` afetado.
4. Após estabilizar, registrar causa raiz, impacto e ação preventiva.
