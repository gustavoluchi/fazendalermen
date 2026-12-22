# Google Analytics 4 — Fazenda Lermen

A coleta no site já está configurada com o Measurement ID **`G-787S9H9HV7`**, Google Consent Mode v2 (LGPD), link **Gerenciar cookies** no rodapé, eventos de e-commerce, contato e leilões online.

## 1. Ajustes recomendados no painel do GA4 (manual, ~5 min)

Acesse [analytics.google.com](https://analytics.google.com) na propriedade da Fazenda Lermen:

1. **Retenção de dados (14 meses):**
   *Admin → Coleta e modificação de dados → Retenção de dados* → altere de `2 meses` para **`14 meses`**.
2. **Dimensões personalizadas:**
   *Admin → Exibição de dados → Definições personalizadas → Criar dimensão personalizada* (escopo **Evento**):
   - `lead_type` (`order_request`, `contact_form`)
   - `channel` (`whatsapp`, `phone`, `email`)
   - `placement` (`home_cta`, `contact_section`, `footer`, `checkout_confirmation`, `product_detail`)
   - `filter_type` (`category`, `sort`)
   - `filter_value`
   - `order_id`
   - `auction_id`
   - `lot_slug`
3. **Eventos-chave (conversões):**
   *Admin → Exibição de dados → Eventos* → marque como **Evento-chave**:
   - `generate_lead`
   - `contact_click`
   - `auction_approval_requested`
   - `place_bid`
   - `auction_won`
   - `purchase`
4. **Google Search Console:**
   *Admin → Links de produto → Links do Search Console* → vincule `fazendalermen.com.br`.
5. **Tráfego interno:**
   Mantenha `NEXT_PUBLIC_GA_MEASUREMENT_ID` vazio em ambientes de teste/preview ou configure filtro de IP interno no fluxo da Web.

## 2. Eventos server-side (`purchase` e `auction_won`) — Measurement Protocol

Quando um comprador **aceita** os cookies (`fazendalermen_cookie_consent = granted`), o site captura o `client_id` do cookie `_ga` e salva no pedido/lance. Quando:
- o pedido é marcado como **concluído** (`status = completed`), o backend envia `purchase` (apenas uma vez, controlado por `gaPurchaseSent`).
- um leilão é encerrado com vencedor, o backend envia `auction_won`.

Para ativar:
1. No GA4: *Admin → Fluxos de dados → Web → Segredos da API do Measurement Protocol → Criar*.
2. Configure no Coolify (e localmente via SOPS se quiser testar):
   ```env
   GA_MEASUREMENT_PROTOCOL_API_SECRET=<seu_segredo>
   ```

## 3. Métricas no Payload Admin e no `/api/mcp` (`get_storefront_analytics`) — Data API v1

A aplicação já possui integração nativa com a **Google Analytics Data API v1** (usando `jose` + `fetch`, sem SDK extra).

1. No Google Cloud Console:
   - Ative a **Google Analytics Data API** (`analyticsdata.googleapis.com`).
   - Crie uma **Conta de serviço** (Service Account) e gere uma chave JSON.
2. No GA4:
   - *Admin → Gerenciamento de acesso da propriedade* → adicione o `client_email` da conta de serviço com papel **Leitor (Viewer)**.
   - Copie o **ID da propriedade** (numérico, ex.: `123456789`).
3. Configure no Coolify:
   ```env
   GA4_PROPERTY_ID=123456789
   GA4_SERVICE_ACCOUNT_JSON=<JSON_ou_base64_da_chave>
   ```
   *(Alternativa: use `GA4_CLIENT_EMAIL` e `GA4_PRIVATE_KEY` separados.)*

Após o redeploy, os indicadores dos últimos 30 dias aparecem automaticamente em `/admin` e ficam disponíveis para a Muse AI pela tool `get_storefront_analytics`.

## 4. (Opcional) MCP oficial do Google Analytics para uso local

Para consultas ad-hoc no seu CLI/editor pessoal:

```json
{
  "mcpServers": {
    "google-analytics": {
      "command": "uvx",
      "args": ["analytics-mcp"]
    }
  }
}
```
