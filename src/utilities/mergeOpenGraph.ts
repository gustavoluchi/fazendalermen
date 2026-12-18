import type { Metadata } from 'next'

const defaultOpenGraph: Metadata['openGraph'] = {
  type: 'website',
  description: 'Conheça a Fazenda Lermen e nosso plantel de bovinos Angus, ovinos Texel e cavalos Crioulos.',
  locale: 'pt_BR',
  siteName: 'Fazenda Lermen',
  title: 'Fazenda Lermen',
}

export const mergeOpenGraph = (og?: Partial<Metadata['openGraph']>): Metadata['openGraph'] => {
  return {
    ...defaultOpenGraph,
    ...og,
    images: og?.images ? og.images : defaultOpenGraph.images,
  }
}
