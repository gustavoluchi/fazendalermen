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

Quando a versão de `pg_dump`/`pg_restore` do host divergir da versão do PostgreSQL em execução (ex.: Ubuntu com cliente PG 16 e contêiner PG 19), defina `PG_CONTAINER="<nome-do-container-postgres>"` para executar as ferramentas dentro do próprio contêiner (sem expor senhas na linha de comando).

O script gera um arquivo `.tar.gz.age` com dump do PostgreSQL (`pg_dump --format=custom`) + `public/media`, criptografado com `age`, envia para armazenamento externo se `BACKUP_RCLONE_REMOTE` estiver definido, e mantém 14 dias localmente (`BACKUP_RETENTION_DAYS`).

### Teste periódico de restauração

```bash
AGE_KEY_FILE=/caminho/seguro/recovery.key \
PG_CONTAINER="<nome-do-container-postgres>" \
RESTORE_TEST_DATABASE_URL="postgres://.../restore_test" \
./scripts/restore-test.sh /caminho/fazendalermen-backup-YYYYMMDDTHHMMSSZ.tar.gz.age
```

Sugestão de agendamento semanal (`cron`) para verificar o backup mais recente:

```bash
30 4 * * 0 LATEST="$(ls -1t /caminho/backups/fazendalermen-backup-*.tar.gz.age | head -n 1)" && AGE_KEY_FILE=/caminho/seguro/recovery.key PG_CONTAINER="<nome-do-container-postgres>" RESTORE_TEST_DATABASE_URL="postgres://.../restore_test" /app/scripts/restore-test.sh "$LATEST" >> /var/log/fazenda-restore-test.log 2>&1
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

### Monitoramento do navegador

Importe [Fazenda Lermen · Navegador](openobserve-browser-dashboard.json) em **Dashboards → Import → Custom** no OpenObserve. O painel mostra erros por categoria de página e p75 com número de amostras para LCP, INP e CLS. LCP e INP estão em milissegundos. CLS não tem unidade. As medições representam apenas visitantes que optaram por compartilhar métricas.

Na loja e no painel, relatórios de falha contêm categorias de página e de erro e podem incluir a localização em um arquivo de código compilado. O envio de Core Web Vitals usa a mesma preferência dos cookies de análise do Google Analytics. A escolha vale para a loja e o painel. Ao aceitar, recarregue a página para medir a navegação com consentimento desde o início.

1. Atualize o `/usr/local/sbin/fazenda-monitor` com a versão deste repositório e confirme a exclusão de `browser.error` na consulta de alertas operacionais. Aplique o mesmo filtro a qualquer alerta do OpenObserve que conte erros do aplicativo pelo nível de severidade.
2. No Coolify, ative `BROWSER_MONITORING_ENABLED=true` na aplicação web. Mantenha `NEXT_PUBLIC_SERVER_URL` apontando para a origem pública efetiva. Confirme que uma falha de teste e um LCP com consentimento aparecem no painel em cada área. Verifique que a consulta do monitor operacional ignora as falhas do navegador.
3. Para desativar a ingestão, defina `BROWSER_MONITORING_ENABLED=false` e reimplante a aplicação web. Confirme que o endpoint retorna `404`.

Para validar localmente, inicie o banco e o OpenObserve, rode o build e execute as jornadas com vídeo.

```sh
pnpm db:up
pnpm obs:up
sops exec-env secrets.enc.json 'pnpm build'
sops exec-env secrets.enc.json 'env CI=1 BROWSER_MONITORING_ENABLED=true pnpm test:e2e --project chromium tests/e2e/browser-monitoring.e2e.spec.ts'
```

## 6. Leilões online, worker de encerramento e fila de notificações

### Topologia de implantação

Em produção o Coolify usa o Dockerfile da branch `deploy/production`. O host ARM executa o timer `fazenda-monitor.timer` a cada minuto. Ele acompanha a imagem do contêiner web saudável e cria o `fazenda-auction-worker` na rede `coolify`, sem portas publicadas. O Docker reinicia o processo se ele sair. O monitor substitui o contêiner quando o heartbeat falha ou quando o Coolify troca a instância web.

Para reinstalar, copie `scripts/production/` ao host. Em `/etc/fazenda-monitor.env` (root, modo 0600), defina `WEB_UUID` com o UUID do app, `DB_PREFIX` com o prefixo do contêiner PostgreSQL incluindo o hífen final e `ALERT_TO` com o e-mail do operador. O monitor lê as variáveis do Docker localmente. Restrinja a instalação ao administrador do host.

```sh
sudo install -m 0755 monitor.py /usr/local/sbin/fazenda-monitor
sudo install -m 0644 fazenda-monitor.service fazenda-monitor.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now fazenda-monitor.timer
sudo systemctl start fazenda-monitor.service
sudo journalctl -u fazenda-monitor.service -n 10
sudo docker exec fazenda-auction-worker node scripts/auction-worker-health.cjs
```

O monitor verifica atrasos de encerramento superiores a dois minutos, falhas definitivas, notificações atrasadas por cinco minutos e erros dos últimos cinco minutos no OpenObserve. Envia e-mail via Resend na mudança de estado e repete falhas persistentes a cada hora. A queda completa do host ou do Resend exige monitoramento externo. Para manutenção, desative o timer antes de parar o worker. Para voltar ao Compose, desative o timer e remova o worker gerenciado antes de ativar outro consumidor.

O `compose.coolify.yaml` oferece uma implantação alternativa com três serviços:

- `app`: servidor Next.js + Payload CMS (porta interna `3000`, executa `pnpm payload migrate` na subida).
- `auction-worker`: processo dedicado executando `pnpm exec tsx scripts/close-auctions.ts`, responsável por encerrar leilões vencidos com paginação segura (filtrando IDs em backoff antes do `LIMIT`) e drenar a fila persistente `auction-notifications` (que cobre e-mails de leilões **e** pedidos comuns da loja: criação e atualização de status).
- `postgres`: PostgreSQL com volume persistente (`postgres-data`), também usado como armazenamento compartilhado de rate limiting (`rate_limit_buckets`) e sinalização em tempo real (`LISTEN/NOTIFY` no canal `auction_events`).

Variáveis operacionais relevantes:

- `AUCTION_SETTLEMENT_DELAY_ALERT_MS` (padrão `120000`): tempo após `endsAt` em que um leilão ainda `scheduled` gera alerta de atraso (`auction.settlement_delayed`).
- `AUCTION_ALERT_WEBHOOK_URL` (opcional): webhook para alertas automáticos de atraso no encerramento, falhas repetidas (`>= 3` tentativas) e notificações em falha definitiva (`failed`). Cooldown de 15 minutos por tipo de alerta.
- `RATE_LIMIT_STORE` (padrão `postgres`): armazena limites em `rate_limit_buckets` para resistir a reinicializações e múltiplas réplicas. Use `memory` apenas em testes isolados de processo único.
- `RATE_LIMIT_TRUSTED_PROXY_HOPS` (padrão `1`): quantidade de proxies reversos confiáveis que acrescentam IPs ao cabeçalho `X-Forwarded-For` (lido da direita para a esquerda para impedir spoofing). Use `0` para ignorar `X-Forwarded-For`.
- `RATE_LIMIT_IP_HEADER` (opcional): cabeçalho explícito preenchido pelo proxy/CDN (ex.: `cf-connecting-ip`, `x-real-ip`).

### Verificações de saúde (Health checks)

- **App**: `scripts/health.cjs` (Coolify/Docker `HEALTHCHECK`).
- **Auction Worker**: `scripts/auction-worker-health.cjs` verifica `/tmp/auction-worker-heartbeat` (deve ser atualizado a cada ciclo de 15s; acima de 60s retorna código `1`).
- **Painel Admin (`/admin`)**: o componente `BeforeDashboard` exibe um banner de erro (`Atenção operacional (e-mails e leilões)`) sempre que houver:
  - notificações em `auction-notifications` (de leilões ou pedidos comuns) com `status = "failed"`, ou
  - leilões em `auctions` com `status = "scheduled"` vencidos há mais de `AUCTION_SETTLEMENT_DELAY_ALERT_MS`.

### Alertas recomendados (OpenObserve + webhook)

Configure alertas para os seguintes eventos estruturados:

- `event = "auction.settlement_failed"` — falha pontual ao encerrar um leilão.
- `event = "auction.settlement_repeated_failure"` — 3 ou mais falhas consecutivas no mesmo leilão (exige ação do operador).
- `event = "auction.settlement_delayed"` — um ou mais leilões vencidos aguardando encerramento além do limite.
- `event = "auction.notification_failed_permanently"` — e-mail de leilão (superação de lance, arrematação ou habilitação) esgotou as tentativas e ficou em `failed`.
- `event = "auction.worker_failed"` — erro inesperado no loop principal do worker.
- `event = "rate_limit.store_fallback"` — falha ao consultar `rate_limit_buckets` no PostgreSQL (degradado para memória local).

### Recuperação manual

1. **Encerrar leilões pendentes manualmente**:
   - Via CLI no contêiner/host: `pnpm auctions:settle`
   - Ou via API (sessão admin): `POST /api/auctions/settle-due`
   - Se um leilão específico continuar falhando com `Cannot reserve the auction lot`, inspecione o produto vinculado em `/admin/collections/products` (`auctionOnly`, `inventory = 1`, `availability = 'available'`). Corrija a inconsistência antes de rodar novamente.
2. **Processar ou reenviar notificações de leilão**:
   - Para drenar pendentes imediatamente (admin): `POST /api/auctions/notifications/process`
   - Para reenviar todas ou uma lista específica de falhas definitivas (admin): `POST /api/auctions/notifications/retry` (corpo opcional `{ "ids": [1, 2] }`).
   - Pelo painel: abra `/admin/collections/auction-notifications`, filtre por `status = Falha definitiva`, leia o campo `Último erro`, altere `Situação` de `Falha definitiva` para `Pendente` e salve (o sistema zera `attempts` e `lastError` automaticamente).
3. **Verificar proxy reverso e rate limiting**:
   - Confirme no Caddy/Traefik do Coolify que `X-Forwarded-For` e/ou `X-Real-IP` são sobrescritos/acrescentados na borda pública.
   - Na origem restrita à Cloudflare, use `RATE_LIMIT_IP_HEADER=cf-connecting-ip`. Revalide a origem antes de abrir outra rota de entrada. Determine a quantidade de proxies pelo caminho efetivo do cabeçalho.
   - Inspecione contadores ativos no banco: `SELECT key, count, reset_at FROM rate_limit_buckets ORDER BY reset_at DESC LIMIT 20;`.

### Responsáveis por falhas de encerramento e venda

| Situação | Responsável | Ação |
| --- | --- | --- |
| Worker parado, heartbeat obsoleto ou `auction.settlement_repeated_failure` | Operador técnico | Verificar logs do `auction-worker`, reiniciar contêiner, inspecionar estado do lote e executar `pnpm auctions:settle`. |
| `auction.notification_failed_permanently` (erro SMTP/Resend ou caixa inválida) | Operador técnico + Renato Lermen | Verificar provedor de e-mail/DNS (SPF/DKIM/DMARC); se o e-mail do comprador for inválido, Renato contata pelo WhatsApp cadastrado e registra o desfecho no pedido. |
| Vencedor desistiu ou venda cancelada pela fazenda | Renato Lermen (comercial) | Cancelar o pedido gerado em `/admin/collections/orders` (`status = cancelled`). Isso libera o bloqueio para desativar `auctionOnly` ou abrir novo leilão para o lote. |

### Checklist de verificação em ambiente isolado / homologação

Antes de grandes eventos ou após alterações de infraestrutura:

1. Restaurar um backup criptografado real em banco/volume isolados com `scripts/restore-test.sh` (valida `products`, `orders`, `users`, `auctions`, `auction_bids`, `auction_approvals` e `auction_notifications`).
2. Validar o envio real de e-mail em produção (Resend/SMTP): confirmação de cadastro, recuperação de senha, solicitação/decisão de habilitação, superação de lance (`outbid`), arrematação (`won_buyer` / `won_farm`) e pedido comum.
3. Percorrer um leilão completo do cadastro à geração do pedido em homologação e verificar `auction-notifications` com `status = sent`.

## 7. Resposta a incidentes

1. Verificar status dos contêineres (`app`, `auction-worker`, `postgres`, `fazenda-openobserve`) no Coolify.
2. Filtrar logs recentes por `level = error` e seguir o `trace_id` nos Traces.
3. Em caso de incidente de segurança/credencial exposta: rotacionar `PAYLOAD_SECRET` / `client_secret` / chaves SMTP ou Resend imediatamente e revogar sessões ou papel `admin` afetado.
4. Após estabilizar, registrar causa raiz, impacto e ação preventiva.
