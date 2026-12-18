import type { CurrenciesConfig, Currency } from '@payloadcms/plugin-ecommerce/types'

export const BRL: Currency = {
  code: 'BRL',
  decimals: 2,
  label: 'Real Brasileiro',
  symbol: 'R$',
}

export const currenciesConfig: CurrenciesConfig = {
  defaultCurrency: 'BRL',
  supportedCurrencies: [BRL],
}
