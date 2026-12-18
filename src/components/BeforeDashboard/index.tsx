import { Banner } from '@payloadcms/ui'
import type React from 'react'

import { SeedButton } from './SeedButton'
import './index.scss'

export const BeforeDashboard: React.FC = () => {
  return (
    <div className="before-dashboard">
      <Banner className="before-dashboard__banner" type="success">
        <h4>Bem-vindo ao painel da Fazenda Lermen!</h4>
      </Banner>
      Primeiros passos:
      <ul className="before-dashboard__instructions">
        <li>
          <SeedButton />
          {' para carregar os animais, categorias, páginas e fotos da Fazenda Lermen e depois '}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/">visite o site</a>
          {' para ver o resultado.'}
        </li>
        <li>
          {'Configure suas chaves do '}
          <a
            href="https://dashboard.stripe.com/test/apikeys"
            rel="noopener noreferrer"
            target="_blank"
          >
            Stripe
          </a>
          {' no arquivo .env para receber pagamentos em Reais (BRL).'}
        </li>
      </ul>
    </div>
  )
}
