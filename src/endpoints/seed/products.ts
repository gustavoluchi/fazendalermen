import type { Category, Media, VariantOption, VariantType } from '@/payload-types'
import type { RequiredDataFromCollectionSlug } from 'payload'
import { paragraph, richText } from './richText'

type SeedProductsArgs = {
  categories: {
    cordeirosTexel: Category
    carneirosReprodutores: Category
    bovinosAngus: Category
    bovinosRedAngus: Category
  }
  images: {
    ovinos: Media
    bovinos: Media
  }
  modalidadeVariantType: VariantType
  modalidadeOptions: {
    individual: VariantOption
    lote5: VariantOption
    lote10: VariantOption
  }
}

export const buildProductsData = ({
  categories,
  images,
  modalidadeVariantType,
}: Omit<SeedProductsArgs, 'modalidadeOptions'>): {
  carneiroReal412: RequiredDataFromCollectionSlug<'products'>
  carneiroReal428: RequiredDataFromCollectionSlug<'products'>
  cordeirosTexelReal: RequiredDataFromCollectionSlug<'products'>
  touroAngusPO: RequiredDataFromCollectionSlug<'products'>
  touroRedAngusPO: RequiredDataFromCollectionSlug<'products'>
  novilhasAngusPO: RequiredDataFromCollectionSlug<'products'>
} => ({
  carneiroReal412: {
    title: 'Carneiro Reprodutor Texel PO — REAL 412',
    slug: 'carneiro-reprodutor-texel-real-412',
    _status: 'published',
    categories: [categories.carneirosReprodutores.id],
    inventory: 1,
    priceInBRLEnabled: true,
    priceInBRL: 680000, // R$ 6.800,00
    livestock: {
      breed: 'texel',
      affix: 'REAL',
      animalCategory: 'carneiro-reprodutor',
      registration: 'ARCO PO',
      tattoo: 'REAL 412',
      averageWeightKg: 108,
      ageMonths: 26,
      lineage: 'Linhagem Cabanha REAL — Seleção de carcaça e precocidade',
    },
    description: richText([
      paragraph(
        'Carneiro reprodutor Texel Puro de Origem (afixo REAL), selecionado na Fazenda Lermen por sua estrutura óssea firme, profundidade de peito e expressiva cobertura muscular de pernil e lombo.',
      ),
      paragraph(
        'Animal registrado na ARCO, com exame andrológico positivo, vacinação em dia e pronto para estação de monta a campo.',
      ),
    ]),
    gallery: [{ image: images.ovinos.id }],
    meta: {
      title: 'Carneiro Reprodutor Texel PO — REAL 412 | Fazenda Lermen',
      description:
        'Carneiro reprodutor Texel Puro de Origem afixo REAL com registro ARCO PO, pronto para cobertura.',
      image: images.ovinos.id,
    },
  },

  carneiroReal428: {
    title: 'Carneiro Reprodutor Texel PO — REAL 428',
    slug: 'carneiro-reprodutor-texel-real-428',
    _status: 'published',
    categories: [categories.carneirosReprodutores.id],
    inventory: 1,
    priceInBRLEnabled: true,
    priceInBRL: 540000, // R$ 5.400,00
    livestock: {
      breed: 'texel',
      affix: 'REAL',
      animalCategory: 'carneiro-reprodutor',
      registration: 'ARCO PO',
      tattoo: 'REAL 428',
      averageWeightKg: 94,
      ageMonths: 18,
      lineage: 'Linhagem Cabanha REAL — Destaque em ganho de peso sobreano',
    },
    description: richText([
      paragraph(
        'Borrego reprodutor Texel PO de afixo REAL, destaque de safra pela velocidade de crescimento, aprumos corretos e excelente caracterização racial.',
      ),
      paragraph(
        'Indicado tanto para rebanhos puros quanto para cruzamento industrial visando cordeiros pesados e precoces.',
      ),
    ]),
    gallery: [{ image: images.ovinos.id }],
    meta: {
      title: 'Carneiro Reprodutor Texel PO — REAL 428 | Fazenda Lermen',
      description:
        'Carneiro jovem Texel PO afixo REAL, 18 meses, com registro ARCO e excelente ganho de peso.',
      image: images.ovinos.id,
    },
  },

  cordeirosTexelReal: {
    title: 'Cordeiros Texel — Afixo REAL',
    slug: 'cordeiros-texel-afixo-real',
    _status: 'published',
    categories: [categories.cordeirosTexel.id],
    enableVariants: true,
    variantTypes: [modalidadeVariantType.id],
    priceInBRLEnabled: true,
    priceInBRL: 115000, // R$ 1.150,00 base
    livestock: {
      breed: 'texel',
      affix: 'REAL',
      animalCategory: 'cordeiro',
      registration: 'ARCO PO / Controle Cabanha REAL',
      tattoo: 'Safra REAL',
      averageWeightKg: 42,
      ageMonths: 5,
      lineage: 'Filhos de carneiros reprodutores Texel PO afixo REAL',
    },
    description: richText([
      paragraph(
        'Cordeiros Texel criados a pasto na Fazenda Lermen sob o afixo REAL. Lotes homogêneos, precoces e com ótimo acabamento de carcaça.',
      ),
      paragraph(
        'Disponíveis para aquisição individual ou em lotes fechados de 5 e 10 cabeças, ideais para recria, terminação ou formação de plantel.',
      ),
    ]),
    gallery: [{ image: images.ovinos.id }],
    meta: {
      title: 'Cordeiros Texel Afixo REAL | Fazenda Lermen',
      description:
        'Cordeiros Texel da Fazenda Lermen (afixo REAL) disponíveis individualmente ou em lotes de 5 e 10 cabeças.',
      image: images.ovinos.id,
    },
  },

  touroAngusPO: {
    title: 'Touro Angus PO — Fazenda Lermen',
    slug: 'touro-angus-po-fazenda-lermen',
    _status: 'published',
    categories: [categories.bovinosAngus.id],
    inventory: 3,
    priceInBRLEnabled: true,
    priceInBRL: 1850000, // R$ 18.500,00
    livestock: {
      breed: 'angus',
      affix: 'Fazenda Lermen',
      animalCategory: 'touro-reprodutor',
      registration: 'ABA PO',
      tattoo: 'FL 208',
      averageWeightKg: 760,
      ageMonths: 28,
      lineage: 'Genética Angus PO — Precocidade, fertilidade e carcaça',
    },
    description: richText([
      paragraph(
        'Touro Angus Preto Puro de Origem criado a campo na Fazenda Lermen sob a administração de Renato Lermen. Destaque em circunferência escrotal, docilidade e rendimento de carne.',
      ),
      paragraph(
        'Entregue com registro definitivo na Associação Brasileira de Angus (ABA), exames sanitários e avaliação andrológica completa.',
      ),
    ]),
    gallery: [{ image: images.bovinos.id }],
    meta: {
      title: 'Touro Angus PO — Fazenda Lermen',
      description:
        'Touro reprodutor Angus Puro de Origem registrado na ABA, selecionado a campo na Fazenda Lermen.',
      image: images.bovinos.id,
    },
  },

  touroRedAngusPO: {
    title: 'Touro Red Angus PO — Fazenda Lermen',
    slug: 'touro-red-angus-po-fazenda-lermen',
    _status: 'published',
    categories: [categories.bovinosRedAngus.id],
    inventory: 2,
    priceInBRLEnabled: true,
    priceInBRL: 1920000, // R$ 19.200,00
    livestock: {
      breed: 'red-angus',
      affix: 'Fazenda Lermen',
      animalCategory: 'touro-reprodutor',
      registration: 'ABA PO',
      tattoo: 'FL 315',
      averageWeightKg: 785,
      ageMonths: 30,
      lineage: 'Genética Red Angus PO — Rusticidade e adaptação a campo',
    },
    description: richText([
      paragraph(
        'Touro Red Angus Puro de Origem de pelagem uniforme, excelente profundidade corporal e forte adaptação ao manejo extensivo e integrado lavoura-pecuária.',
      ),
      paragraph(
        'Pronto para cobertura imediata, com documentação sanitária e registro PO em dia.',
      ),
    ]),
    gallery: [{ image: images.bovinos.id }],
    meta: {
      title: 'Touro Red Angus PO — Fazenda Lermen',
      description:
        'Touro reprodutor Red Angus Puro de Origem com registro ABA PO da Fazenda Lermen.',
      image: images.bovinos.id,
    },
  },

  novilhasAngusPO: {
    title: 'Novilhas Angus & Red Angus PO',
    slug: 'novilhas-angus-red-angus-po',
    _status: 'published',
    categories: [categories.bovinosAngus.id, categories.bovinosRedAngus.id],
    enableVariants: true,
    variantTypes: [modalidadeVariantType.id],
    priceInBRLEnabled: true,
    priceInBRL: 950000, // R$ 9.500,00 base
    livestock: {
      breed: 'angus',
      affix: 'Fazenda Lermen',
      animalCategory: 'novilha-matriz',
      registration: 'ABA PO',
      tattoo: 'Safra FL',
      averageWeightKg: 430,
      ageMonths: 20,
      lineage: 'Matrizes Angus e Red Angus PO — Alta habilidade materna',
    },
    description: richText([
      paragraph(
        'Novilhas Angus e Red Angus Puro de Origem selecionadas para reposição de plantel de elite. Animais precoces, padronizados e criados sobre pastagens cultivadas.',
      ),
      paragraph(
        'Disponíveis individualmente ou em lote de 5 cabeças com condições especiais para criadores.',
      ),
    ]),
    gallery: [{ image: images.bovinos.id }],
    meta: {
      title: 'Novilhas Angus & Red Angus PO | Fazenda Lermen',
      description:
        'Novilhas Puro de Origem Angus e Red Angus da Fazenda Lermen, disponíveis individualmente ou em lote.',
      image: images.bovinos.id,
    },
  },
})

export const buildVariant = ({
  productID,
  option,
  priceInBRL,
  inventory,
  title,
}: {
  productID: number | string
  option: VariantOption
  priceInBRL: number
  inventory: number
  title: string
}): RequiredDataFromCollectionSlug<'variants'> => ({
  _status: 'published',
  product: productID as number,
  options: [option.id],
  priceInBRLEnabled: true,
  priceInBRL,
  inventory,
  title,
})
