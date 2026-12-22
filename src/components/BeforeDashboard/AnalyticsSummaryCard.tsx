import type React from 'react'

import { getGAMeasurementId } from '@/lib/analytics'
import { getStorefrontAnalyticsSummary, isGA4DataApiConfigured } from '@/lib/ga4DataApi'

const numberFmt = new Intl.NumberFormat('pt-BR')

export async function AnalyticsSummaryCard(): Promise<React.JSX.Element> {
  const measurementId = getGAMeasurementId()

  if (!isGA4DataApiConfigured()) {
    return (
      <section className="before-dashboard__analytics" aria-label="Resumo do Google Analytics 4">
        <p className="before-dashboard__analytics-title">
          Google Analytics 4{measurementId ? ` (${measurementId})` : ''}
        </p>
        <p className="before-dashboard__analytics-note">
          Coleta configurada no site. Para exibir métricas de visitas, leads e lances aqui e no
          MCP, defina <code>GA4_PROPERTY_ID</code> e <code>GA4_SERVICE_ACCOUNT_JSON</code>.
        </p>
      </section>
    )
  }

  try {
    const summary = await getStorefrontAnalyticsSummary({ days: 30, topLimit: 5 })
    const metrics = [
      { label: 'Sessões (30d)', value: summary.overview.sessions },
      { label: 'Visitantes (30d)', value: summary.overview.totalUsers },
      { label: 'Visualizações', value: summary.overview.screenPageViews },
      { label: 'Pedidos / Leads', value: summary.funnelEvents.generate_lead?.count ?? 0 },
      { label: 'Cliques WhatsApp', value: summary.funnelEvents.contact_click?.count ?? 0 },
      { label: 'Lances', value: summary.funnelEvents.place_bid?.count ?? 0 },
      { label: 'Vendas confirmadas', value: summary.funnelEvents.purchase?.count ?? 0 },
    ]

    return (
      <section className="before-dashboard__analytics" aria-label="Resumo do Google Analytics 4">
        <p className="before-dashboard__analytics-title">
          Google Analytics 4 — últimos 30 dias{measurementId ? ` (${measurementId})` : ''}
        </p>
        <div className="before-dashboard__kpis">
          {metrics.map((metric) => (
            <div className="before-dashboard__kpi" key={metric.label}>
              <span className="before-dashboard__kpi-label">{metric.label}</span>
              <strong className="before-dashboard__kpi-value">
                {numberFmt.format(metric.value)}
              </strong>
            </div>
          ))}
        </div>
        {summary.topPages.length > 0 ? (
          <div className="before-dashboard__top-pages">
            <p className="before-dashboard__analytics-note">Páginas mais acessadas:</p>
            <ul>
              {summary.topPages.map((page) => (
                <li key={page.path}>
                  <span>{page.path}</span>
                  <span>{numberFmt.format(page.views)} views</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>
    )
  } catch {
    return (
      <section className="before-dashboard__analytics" aria-label="Resumo do Google Analytics 4">
        <p className="before-dashboard__analytics-title">Google Analytics 4</p>
        <p className="before-dashboard__analytics-note">
          Não foi possível carregar as métricas agora. Verifique as credenciais da Data API v1 e
          tente novamente em alguns instantes.
        </p>
      </section>
    )
  }
}
