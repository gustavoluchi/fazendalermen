export type SortFilterItem = {
  reverse: boolean
  slug: null | string
  title: string
}

export const defaultSort: SortFilterItem = {
  slug: null,
  reverse: false,
  title: 'Ordem alfabética A-Z',
}

export const sorting: SortFilterItem[] = [
  defaultSort,
  { slug: '-createdAt', reverse: true, title: 'Mais recentes' },
  { slug: 'priceInBRL', reverse: false, title: 'Preço: Menor para maior' }, // asc
  { slug: '-priceInBRL', reverse: true, title: 'Preço: Maior para menor' },
]
