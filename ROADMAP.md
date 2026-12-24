# Roteiro — Observabilidade e registros

Plano de registros, rastreamento e métricas para a **Fazenda Lermen** (Next.js + Payload CMS + PostgreSQL em uma VPS).

## 1. Organizar os registros de erros

- [x] Configurar `loggingLevels` em `src/payload.config.ts` para registrar erros esperados de usuário `4xx` (`AuthenticationError`, `ValidationError`, `NotFound`, `Forbidden`) sem rastreamento de pilha.
- [x] Reservar `error` e rastreamentos de pilha para falhas inesperadas de servidor `5xx` e erros de programação.

## 2. Instrumentar a aplicação com OpenTelemetry

- [x] Adicionar `src/instrumentation.ts` no Next.js usando OpenTelemetry para emitir **rastreamentos**, **métricas** e **registros** via OTLP.
- [x] Conectar o registrador **Pino** do Payload ao OpenTelemetry para incluir `trace_id` em cada linha de registro e vinculá-la ao rastreamento da requisição.
- [x] Como a aplicação usa OpenTelemetry (OTLP), é possível trocar os sistemas de armazenamento posteriormente sem alterar o código.

## 3. Serviços próprios de observabilidade na VPS de produção

O serviço `fazenda-openobserve` usa `compose.openobserve.coolify.yaml` no Coolify, com volume persistente, limite de 1 GiB e retenção de 14 dias. A aplicação envia os três sinais diretamente por OTLP HTTP.

- Configure `OTEL_EXPORTER_OTLP_ENDPOINT=http://fazenda-openobserve-<uuid-do-serviço>:5080/api/default` no ambiente de execução do site. O SDK acrescenta os caminhos de cada sinal.
- Use o passcode de ingestão do OpenObserve em `OTEL_EXPORTER_OTLP_HEADERS=Authorization=Basic%20<base64-de-email:passcode>`. Codifique os caracteres especiais do valor em formato URL. Não use a senha de administração na aplicação.
- Para acessar a interface, abra `ssh -N -L 127.0.0.1:15080:127.0.0.1:5080 usuario@servidor` e visite http://127.0.0.1:15080. O login inicial é `admin@fazendalermen.com.br` e a senha inicial é o prefixo literal `Aa1!` seguido do valor de `SERVICE_PASSWORD_64_OPENOBSERVE` do serviço no Coolify.
- O MCP de produção permite leitura e escrita. Use o túnel SSH acima e autenticação Basic de uma conta dedicada em `http://127.0.0.1:15080/api/default/mcp`. Mantenha as credenciais fora do repositório.

## 4. Desenvolvimento local

1. Execute `pnpm obs:up`. Se já tiver um arquivo `.env`, copie as linhas `OTEL_` de `.env.example` e reinicie a aplicação. Se usar somente SOPS, defina as mesmas variáveis no ambiente de desenvolvimento.
2. Abra http://127.0.0.1:5080 com `admin@localhost.test` e `Local-OpenObserve1!`. Essas credenciais públicas são exclusivas para desenvolvimento local.
3. Faça uma requisição à aplicação e procure o serviço `fazendalermen` em Traces. Registros emitidos dentro de um span ativo compartilham seu `trace_id`.
4. Execute `pnpm obs:down` para parar o serviço preservando os dados.

# Fazenda Lermen — Checklist para produção

Antes de adicionar mais funcionalidades, priorizar uma operação de venda de animais funcional, infraestrutura confiável e informações reais dos produtos. Algumas decisões comerciais definirão o restante do processo de compra.

## 1. Decisões comerciais

Definir antes de implementar as etapas restantes da compra.

| Decisão | Opções | Recomendação |
|---|---|---|
| Modelo de venda | Compra direta, reserva ou orçamento | Pedido pendente até aprovação de Renato |
| Pagamento | Pix, cartão de crédito ou transferência | Pix e transferência inicialmente |
| Reserva | Pagamento integral, sinal ou sem sinal | Sinal configurável |
| Preços | Públicos, sob consulta ou negociáveis | Preços públicos com negociação pelo WhatsApp |
| Entrega | Retirada na fazenda, entrega ou transporte terceirizado | Frete por conta do comprador, fora do total do pedido |
| Estoque | Animais individuais, lotes ou ambos | Ambos |
| Disponibilidade | Disponível, reservado ou vendido | Usar os três estados |
| Cadastro de clientes | Obrigatório, opcional ou compra como visitante | Opcional |
| Venda de cavalos | Anúncios comerciais ou conteúdo institucional | Institucional inicialmente |
| Agricultura | Anúncios comerciais ou conteúdo institucional | Institucional inicialmente |
| Abrangência geográfica | RS, Sul do Brasil ou todo o país | Confirmar com Renato |
| Administração | Renato, familiares ou funcionários | Contas individuais de administrador |
| Domínio | .com.br, .com ou ambos | Preferir fazendalermen.com.br, sujeito à disponibilidade |

### Experiência de compra recomendada

```text
Consultar animais
      ↓
Selecionar animal ou lote
      ↓
Solicitar compra
      ↓
Informar nome e pelo menos um contato (e-mail ou celular com DDD). Frete por conta do comprador.
      ↓
Registrar pedido pendente e abrir o WhatsApp com a mensagem pronta
      ↓
Cliente envia a mensagem e Renato avalia a venda
      ↓
Renato aprova a venda e combina o transporte
      ↓
Cliente paga o sinal
      ↓
Reserva confirmada
      ↓
Documentação e transporte
      ↓
Venda concluída
```

O WhatsApp deve permanecer disponível durante todo o processo.

## 2. Catálogo e gestão dos animais

Prioridade crítica.

- [ ] Substituir fotografias geradas por fotografias reais dos animais.
- [ ] Substituir produtos de demonstração por animais reais.
- [ ] Confirmar preços e quantidades disponíveis.
- [ ] Validar genealogias e registros.
- [x] Adicionar identificação individual dos animais.
- [x] Adicionar data de nascimento e idade calculada automaticamente.
- [x] Adicionar sexo, peso e data da pesagem.
- [x] Adicionar informações de pai, mãe e pedigree.
- [x] Permitir anexar certificados de registro.
- [x] Adicionar vídeos dos animais.
- [x] Adicionar os estados disponível, reservado e vendido.
- [x] Permitir selecionar animais em destaque.
- [x] Adicionar histórico de animais vendidos.
- [x] Permitir preços negociados individualmente.
- [x] Implementar estoque compartilhado entre animais individuais e lotes.

Ao vender um lote de dez cordeiros, o estoque individual deve diminuir em dez quando as ofertas usarem o mesmo rebanho.

### Informações por categoria

| Categoria | Informações adicionais |
|---|---|
| Cordeiros Texel | Peso médio, idade, quantidade, preço por cabeça e preço do lote |
| Carneiros reprodutores | Registro ARCO, pedigree e avaliação reprodutiva |
| Angus e Red Angus | Registro, genealogia, avaliações genéticas e peso |
| Novilhas | Situação de prenhez, idade e genealogia |
| Cavalos Crioulos | Registro ABCCC, genealogia, treinamento e conquistas |

## 3. Finalização de compra, pagamentos e pedidos

Prioridade crítica. A integração com Stripe existe no código, mas o processo de pagamento em produção ainda precisa ser definido e validado.

- [ ] Confirmar o provedor de pagamento e a possibilidade de usá-lo para transações de animais.
- [ ] Decidir se o Stripe será mantido ou se outro provedor será integrado.
- [ ] Implementar Pix, caso seja escolhido.
- [x] Implementar solicitações de reserva.
- [x] Implementar sinais configuráveis.
- [x] Implementar expiração de reservas.
- [x] Impedir compras simultâneas do mesmo animal.
- [x] Validar preços e estoque no servidor.
- [ ] Implementar confirmação de pagamento e processamento de webhooks.
- [ ] Tratar notificações de pagamento duplicadas com segurança.
- [x] Implementar cancelamentos e reembolsos.
- [x] Implementar cotação de transporte.
- [x] Adicionar notificações sobre o estado do pedido.
- [x] Remover instruções de configuração destinadas a desenvolvedores da página de compra.
- [x] Testar toda a jornada de compra.

### Estados sugeridos para pedidos

- Pendente de aprovação
- Aprovado
- Aguardando pagamento
- Pagamento parcial
- Reservado
- Documentação em preparação
- Aguardando retirada
- Em transporte
- Concluído
- Cancelado
- Reembolsado

## 4. Contato e comunicação

Prioridade crítica. Os contatos públicos já são exibidos.

| Canal | Situação |
|---|---|
| contato@fazendalermen.com.br | ✅ Adicionado |
| (51) 99328-0193 | ✅ Adicionado |
| WhatsApp | ✅ Adicionado |
| Formulário de contato | 🟡 Parcialmente configurado |
| Envio de e-mails em produção | ⬜ Pendente de verificação |
| Notificações de pedidos | ⬜ Pendente |

- [ ] Configurar credenciais SMTP de produção.
- [x] Enviar mensagens do formulário para contato@fazendalermen.com.br.
- [ ] Verificar o domínio remetente e a autenticação de e-mail.
- [ ] Testar e-mails de recuperação de senha.
- [ ] Testar e-mails de confirmação aos clientes.
- [x] Adicionar botões de WhatsApp às páginas individuais de produtos.
- [x] Incluir automaticamente informações do produto nas mensagens de WhatsApp.
- [ ] Adicionar horário de atendimento.
- [ ] Confirmar a localização da fazenda e as orientações para visitas.
- [ ] Adicionar Instagram e outras redes sociais oficiais.
- [x] Adicionar proteção contra spam ao formulário.

O formulário criado pela carga inicial envia uma confirmação ao cliente, mas não possui uma notificação por e-mail configurada para a fazenda.

Exemplo de mensagem para um produto:

> Olá! Tenho interesse no Carneiro Reprodutor Texel PO — REAL 412, anunciado por R$ 6.800,00. Gostaria de confirmar a disponibilidade e as condições de transporte.

## 5. Identidade visual e conteúdo

Prioridade alta.

- [ ] Aprovar o logotipo final da Fazenda Lermen.
- [ ] Confirmar as cores e a tipografia da marca.
- [ ] Adicionar fotografias reais da fazenda.
- [ ] Adicionar fotografias de Renato e da família, se desejado.
- [ ] Escrever a história real da Fazenda Lermen.
- [ ] Confirmar o ano de fundação.
- [ ] Confirmar município e estado.
- [ ] Apresentar os afixos REAL e GILAR.
- [ ] Adicionar prêmios e resultados reais de exposições.
- [ ] Adicionar depoimentos verificados de clientes.
- [x] Adicionar perguntas frequentes.
- [ ] Revisar todos os textos em português.
- [x] Remover referências restantes ao modelo original e textos em inglês.
- [ ] Criar ícone do site e imagens para compartilhamento em redes sociais.
- [ ] Verificar os layouts em computadores, tablets e celulares.
- [ ] Revisar acessibilidade e navegação por teclado.

### Estrutura sugerida para o site

```text
Início
Animais à venda
├── Cordeiros Texel
├── Carneiros Reprodutores
├── Angus
└── Red Angus

A Fazenda
├── Nossa História
├── Genética REAL
├── Crioulo GILAR
└── Agricultura

Como comprar
Perguntas frequentes
Contato
Minha conta
```

## 6. Documentação legal, fiscal e dos animais

Prioridade crítica. Confirmar os requisitos aplicáveis com a contabilidade, o veterinário e a assessoria jurídica da fazenda.

- [ ] Definir a identidade legal e a inscrição fiscal do vendedor.
- [ ] Confirmar os procedimentos de emissão de notas fiscais.
- [ ] Confirmar a documentação de transporte dos animais, incluindo GTA quando aplicável.
- [ ] Confirmar a documentação sanitária.
- [ ] Definir os procedimentos de transferência de pedigree e registro.
- [ ] Definir a responsabilidade pelo transporte.
- [ ] Definir políticas de cancelamento e sinal.
- [ ] Definir procedimentos para disputas relacionadas à saúde dos animais.
- [x] Publicar termos e condições.
- [x] Publicar política de privacidade que contemple a LGPD.
- [ ] Definir procedimentos de retenção de dados pessoais.
- [ ] Definir procedimentos de correção e exclusão de dados dos clientes.
- [ ] Determinar os requisitos de consentimento para cookies conforme as ferramentas de rastreamento utilizadas.

Esses itens exigem revisão. Os requisitos legais aplicáveis não foram verificados independentemente durante a análise do código.

## 7. Infraestrutura de produção

Prioridade crítica. Considera-se a VPS planejada com 20 GB de RAM descrita neste documento.

| Componente | Recomendação |
|---|---|
| Hospedagem | VPS já planejada |
| Aplicação | Next.js e Payload CMS |
| Banco de dados | PostgreSQL |
| Proxy reverso | Caddy |
| HTTPS | Renovação automática de certificados |
| Implantação | Docker Compose |
| Armazenamento de mídia | Volume persistente ou armazenamento compatível com S3 |
| Segredos | Configuração existente com SOPS e age |
| Backups | Backups criptografados fora do servidor |
| Monitoramento | Integração existente com OpenTelemetry e OpenObserve |

### Implantação

- [ ] Registrar e configurar o domínio de produção.
- [ ] Configurar DNS.
- [x] Criar Dockerfile de produção.
- [x] Criar configuração Docker Compose de produção.
- [ ] Configurar HTTPS e proxy reverso.
- [ ] Configurar variáveis de ambiente de produção.
- [ ] Separar os segredos de desenvolvimento e produção.
- [ ] Verificar o backup da chave de recuperação do age.
- [x] Configurar reinicialização automática da aplicação.
- [x] Configurar verificações de saúde da aplicação.
- [x] Configurar armazenamento persistente de mídia.
- [x] Configurar migrações do banco de dados.
- [ ] Criar ambiente de homologação.
- [x] Documentar os procedimentos de implantação e reversão.

### Backups

- [x] Agendar backups diários do PostgreSQL.
- [x] Fazer backup das fotografias e dos documentos enviados.
- [x] Criptografar os backups.
- [x] Armazenar backups fora da VPS de produção.
- [x] Configurar períodos de retenção.
- [ ] Executar um teste completo de restauração.
- [x] Alertar administradores quando os backups falharem.

A coleção de mídia atual grava arquivos em `public/media`. A implantação em produção deve preservar esse diretório ou usar armazenamento persistente de objetos.

## 8. Segurança

Prioridade crítica.

- [x] Desabilitar em produção a carga inicial que apaga dados.
- [ ] Remover usuários, pedidos e transações de demonstração.
- [x] Criar o administrador inicial antes de abrir o cadastro público.
- [ ] Revisar permissões de coleções e campos do Payload.
- [x] Verificar se clientes acessam somente suas próprias informações (`tests/int/securityIsolation.int.spec.ts` e `tests/e2e/recovery-and-security.e2e.spec.ts`).
- [x] Verificar restrições de acesso a pedidos de visitantes (`tests/e2e/recovery-and-security.e2e.spec.ts`).
- [x] Revisar autenticação de administradores e opções de autenticação multifator.
- [x] Limitar a frequência de requisições de autenticação e formulários públicos.
- [x] Revisar restrições de envio de arquivos.
- [x] Configurar cabeçalhos de segurança.
- [ ] Restringir a exposição do banco de dados na rede.
- [ ] Manter privados os serviços de monitoramento.
- [ ] Revisar informações sensíveis nos registros.
- [ ] Auditar dependências.
- [ ] Testar a troca e a recuperação de segredos.

### Dois problemas para resolver imediatamente

O endpoint `/next/seed` exige acesso de administrador, mas a carga inicial apaga dados existentes das coleções. Ele deve ficar indisponível em produção.

O hook `ensureFirstUserIsAdmin` promove automaticamente o primeiro usuário cadastrado a administrador. A inicialização em produção precisa de um processo controlado para criar essa conta.

## 9. SEO e facilidade de descoberta

Prioridade alta.

- [x] Configurar a URL canônica de produção.
- [x] Gerar um mapa do site XML dinâmico.
- [x] Revisar `robots.txt`.
- [x] Corrigir as URLs canônicas dos produtos.
- [x] Adicionar dados estruturados de produtos.
- [x] Adicionar dados estruturados da organização.
- [ ] Configurar o Google Search Console.
- [ ] Decidir se serão usadas ferramentas de análise de acesso.
- [ ] Otimizar imagens e desempenho de carregamento.
- [ ] Adicionar textos alternativos descritivos às imagens.
- [x] Criar metadados para cada categoria.
- [x] Impedir a indexação de páginas privadas de conta e compra.

Termos de pesquisa sugeridos:

- Carneiros Texel reprodutores à venda
- Cordeiros Texel à venda no RS
- Touros Angus PO à venda
- Red Angus genética
- Ovinos Texel REAL
- Fazenda Lermen
- Cavalos Crioulos GILAR

## 10. Testes e garantia de qualidade

Prioridade crítica. O repositório já contém testes de integração e Playwright. Alguns ainda esperam o modelo original de comércio eletrônico do Payload e produtos de demonstração.

- [x] Atualizar os testes para usar o conteúdo da Fazenda Lermen.
- [x] Verificar a renderização da página inicial.
- [x] Verificar filtros e pesquisas no catálogo.
- [x] Verificar formatação e cálculos em reais.
- [x] Verificar preços individuais e de lotes.
- [x] Verificar a consistência do estoque.
- [x] Verificar reservas e expiração.
- [ ] Verificar pagamentos aprovados e recusados.
- [ ] Verificar o tratamento de pagamentos duplicados.
- [x] Verificar cadastro e acesso dos clientes.
- [x] Verificar recuperação de senha (`tests/e2e/recovery-and-security.e2e.spec.ts`).
- [x] Verificar entrega das mensagens do formulário (`tests/int/orderNotificationsAndForms.int.spec.ts` e `tests/e2e/recovery-and-security.e2e.spec.ts`; entrega real via Resend/SMTP ainda deve ser validada em produção).
- [x] Verificar a gestão de produtos pelo administrador.
- [x] Verificar navegação e compra em dispositivos móveis.
- [x] Testar Chrome, Firefox e Safari (matriz Playwright focada em leilões: `auction-mobile`, `auction-firefox`, `auction-webkit`).
- [x] Executar auditorias de acessibilidade e desempenho (checagens de teclado, foco, `aria-live`, `role="status"`/`timer`/`alert` no fluxo de leilão; auditoria geral de desempenho ainda recomendada antes de lançamentos).
- [x] Executar uma compilação de produção.
- [x] Implementar integração contínua.
- [ ] Realizar uma compra e um cancelamento completos em homologação.

## 11. Monitoramento e operações

Prioridade alta. A integração com OpenTelemetry e a observabilidade local já foram iniciadas, conforme o roteiro existente.

- [ ] Implantar monitoramento de produção.
- [ ] Configurar monitoramento de disponibilidade.
- [ ] Configurar alertas de erros da aplicação.
- [ ] Configurar alertas de espaço em disco.
- [ ] Configurar alertas de saúde do banco de dados.
- [ ] Configurar alertas de pagamentos malsucedidos.
- [ ] Configurar alertas de falhas no envio de e-mails.
- [ ] Configurar alertas de falhas nos backups.
- [x] Definir a retenção dos registros.
- [ ] Proteger o acesso ao OpenObserve.
- [x] Documentar a recuperação de incidentes.
- [ ] Definir quem receberá os alertas operacionais.

## 12. Funcionalidades para depois do lançamento

Estas funcionalidades podem aguardar após a primeira versão.

- Integração automatizada com a API do WhatsApp Business.
- Árvores de pedigree interativas.
- Ferramentas de comparação de animais.
- Favoritos dos clientes.
- Notificações de novos animais disponíveis.
- Cálculo automático de frete.
- Painéis avançados de vendas.
- Campanhas de boletins informativos.
- Notícias da fazenda e blog.
- Suporte a outros idiomas.
- Integração com ERP.
- Integrações fiscais automatizadas.
- Aplicativo para celular.

# Fases recomendadas de implementação

| Fase | Escopo | Prioridade |
|---|---|---|
| 1 | Decisões comerciais e regras de venda | 🔴 Crítica |
| 2 | Catálogo real, fotografias e informações da fazenda | 🔴 Crítica |
| 3 | Reservas, estoque e vendas pelo WhatsApp | 🔴 Crítica |
| 4 | Envio de e-mails e comunicação com clientes | 🔴 Crítica |
| 5 | Segurança, migrações e implantação em produção | 🔴 Crítica |
| 6 | Documentação e políticas legais | 🔴 Crítica |
| 7 | Testes automatizados e validação em homologação | 🔴 Crítica |
| 8 | SEO, análise de acessos e monitoramento | 🟠 Alta |
| 9 | Lançamento público | 🟢 Marco |
| 10 | Pagamentos avançados e automação | 🔵 Posterior |

# Recomendação para a primeira versão

Lançar inicialmente a Fazenda Lermen como um catálogo de animais com reservas e vendas assistidas pelo WhatsApp. Os clientes poderão consultar animais reais, examinar sua genética, comparar preços, solicitar reservas e conversar diretamente com a fazenda.

Isso permite validar a demanda e estabelecer os procedimentos de venda antes de investir em mais automação de pagamentos, logística e integrações fiscais.

Renato deve aprovar cada venda. Ao finalizar a compra, o site registra o pedido como pendente e abre uma nova aba do WhatsApp com a mensagem abaixo. O cliente precisa enviá-la. A aprovação é registrada no painel e não confirma pagamento.

> Bom dia! Me chamo {nome}, vim pelo site fazendalermen.com.br e gostaria de comprar os seguintes itens do pedido #{número}.
>
> • 2× Cordeiros Texel (Lote 5 Cabeças) — R$ 5.400,00 cada = R$ 10.800,00
>
> Total do pedido — R$ 10.800,00

A saudação segue o horário de Brasília (UTC−3) no registro do pedido. Usar “Bom dia” das 6h às 11h59, “Boa tarde” das 12h às 17h59 e “Boa noite” nos demais horários. Se o link codificado ultrapassar 2.000 caracteres, enviar uma versão curta com o número e o total do pedido, sem a lista de produtos.

Esta avaliação se baseia na análise do repositório. Uma nova compilação de produção, credenciais reais de pagamento e um servidor implantado não foram verificados durante essa análise.

> **Atualização (23/12/2026):** Os leilões de animais online já foram implementados e endurecidos para produção com fila persistente de notificações (`auction-notifications`), retries e visibilidade/reenvio no painel admin, paginação segura contra bloqueio por falhas repetidas no `auction-worker`, alertas de atraso/falha, rate limiting compartilhado em PostgreSQL (`rate_limit_buckets`) com extração segura de IP atrás de proxy reverso, cobertura Playwright cross-browser (mobile, Firefox e WebKit) com checagens de acessibilidade/teclado, e runbook operacional atualizado. Permanecem pendentes de validação em ambiente de produção real: restauração completa de um backup real de produção em ambiente isolado, verificação de entregabilidade SMTP/Resend em produção (recuperação de senha e confirmações de clientes), verificação do cabeçalho de proxy do Coolify/CDN e decisões comerciais/conteúdo real da fazenda.
