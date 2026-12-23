import { Banner } from '@payloadcms/ui'
import type React from 'react'
import { Suspense } from 'react'

import { isDestructiveSeedAllowed } from '@/lib/security'
import { AnalyticsSummaryCard } from './AnalyticsSummaryCard'
import { AuctionHealthAlert } from './AuctionHealthAlert'
import { OperationalInbox } from './OperationalInbox'
import { SeedButton } from './SeedButton'
import './index.scss'

export const BeforeDashboard: React.FC = () => {
  const allowSeed = isDestructiveSeedAllowed()

  return (
    <div className="before-dashboard">
      <Banner className="before-dashboard__banner" type="success">
        <h4>Bem-vindo ao painel da Fazenda Lermen!</h4>
      </Banner>
      <Suspense fallback={null}>
        <AuctionHealthAlert />
      </Suspense>
      <Suspense fallback={null}>
        <OperationalInbox />
      </Suspense>
      <Suspense fallback={null}>
        <AnalyticsSummaryCard />
      </Suspense>
      Primeiros passos:
      <ul className="before-dashboard__instructions">
        {allowSeed ? (
          <li>
            <SeedButton />
            {' para carregar os animais, categorias, páginas e fotos da Fazenda Lermen e depois '}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/">visite o site</a>
            {' para ver o resultado.'}
          </li>
        ) : (
          <li>
            <a href="/admin/collections/products">Gerencie animais e lotes</a>
            {' no catálogo da Fazenda Lermen.'}
          </li>
        )}
        <li>
          <a href="/admin/collections/orders">Acompanhe os pedidos pendentes</a>
          {' e confirme reservas e aprovações diretamente pelo painel.'}
        </li>
        <li>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/">Visite a loja pública</a>
          {' para conferir como os animais e páginas aparecem para os clientes.'}
        </li>
      </ul>
    </div>
  )
}
