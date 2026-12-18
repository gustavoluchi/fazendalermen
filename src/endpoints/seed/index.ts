import type { CollectionSlug, GlobalSlug, Payload, PayloadRequest, File } from 'payload'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { contactFormData } from './contact-form'
import { contactPageData } from './contact-page'
import { aboutPageData } from './about-page'
import { homePageData } from './home'
import { buildProductsData, buildVariant } from './products'
import { getBetterAuth } from '@/lib/mcp/auth'
import type { Address, Transaction } from '@/payload-types'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

const collections: CollectionSlug[] = [
  'categories',
  'media',
  'pages',
  'products',
  'forms',
  'form-submissions',
  'variants',
  'variantOptions',
  'variantTypes',
  'carts',
  'transactions',
  'addresses',
  'orders',
]

const globals: GlobalSlug[] = ['header', 'footer']

const baseAddressBRData: Transaction['billingAddress'] = {
  title: 'Sr.',
  firstName: 'Carlos',
  lastName: 'Mendes',
  phone: '(51) 99999-0000',
  company: 'Estância São Pedro',
  addressLine1: 'Estrada Municipal km 14',
  addressLine2: 'Zona Rural',
  city: 'Cachoeira do Sul',
  state: 'RS',
  postalCode: '96500-000',
  country: 'BR',
}

async function readLocalSeedFile(fileName: string): Promise<File> {
  const filePath = path.join(dirname, fileName)
  const data = await fs.readFile(filePath)
  const ext = path.extname(fileName).replace('.', '').toLowerCase()
  const mimetype = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : `image/${ext || 'png'}`

  return {
    name: fileName,
    data,
    mimetype,
    size: data.byteLength,
  }
}

export const seed = async ({
  payload,
  req,
}: {
  payload: Payload
  req?: PayloadRequest
}): Promise<void> => {
  payload.logger.info('Populando banco de dados da Fazenda Lermen...')

  payload.logger.info('— Limpando coleções e globais...')

  await Promise.all(
    globals.map((global) =>
      payload.updateGlobal({
        slug: global,
        data: {
          navItems: [],
        },
        depth: 0,
        context: {
          disableRevalidate: true,
        },
      }),
    ),
  )

  for (const collection of collections) {
    await payload.db.deleteMany({ collection, req, where: {} })
    if (payload.collections[collection].config.versions) {
      await payload.db.deleteVersions({ collection, req, where: {} })
    }
  }

  payload.logger.info('— Criando cliente de demonstração...')

  await payload.delete({
    collection: 'users',
    depth: 0,
    where: {
      email: {
        equals: 'cliente@fazendalermen.com.br',
      },
    },
  })

  payload.logger.info('— Carregando imagens da Fazenda Lermen...')

  const [
    heroFile,
    ovinosPlaceholderFile,
    bovinosPlaceholderFile,
    tradicaoFamiliaFile,
    agriculturaFile,
  ] = await Promise.all([
    readLocalSeedFile('hero-fazenda.jpg'),
    readLocalSeedFile('ovinos-placeholder.jpg'),
    readLocalSeedFile('bovinos-placeholder.jpg'),
    readLocalSeedFile('tradicao-familia.jpg'),
    readLocalSeedFile('agricultura-arroz-soja.jpg'),
  ])

  const auth = getBetterAuth(payload)
  const createSeedCustomer = async () => {
    await auth.api.signUpEmail({
      body: {
        name: 'Carlos Mendes',
        email: 'cliente@fazendalermen.com.br',
        password: 'password123',
      },
    })
    const { docs } = await payload.find({
      collection: 'users',
      where: { email: { equals: 'cliente@fazendalermen.com.br' } },
      limit: 1,
      overrideAccess: true,
    })
    const created = docs[0]
    if (!created) throw new Error('Failed to seed demo customer')
    return payload.update({
      collection: 'users',
      id: created.id,
      data: { roles: ['customer'] },
      overrideAccess: true,
    })
  }

  const [
    customer,
    heroImage,
    ovinosPlaceholderImage,
    bovinosPlaceholderImage,
    tradicaoFamiliaImage,
    agriculturaImage,
    cordeirosTexelCategory,
    carneirosReprodutoresCategory,
    bovinosAngusCategory,
    bovinosRedAngusCategory,
  ] = await Promise.all([
    createSeedCustomer(),
    payload.create({
      collection: 'media',
      data: {
        alt: 'Rebanho bovino da Fazenda Lermen em pastagem florida sob céu azul',
      },
      file: heroFile,
    }),
    payload.create({
      collection: 'media',
      data: {
        alt: 'Foto meramente ilustrativa — Rebanho ovino Texel de afixo REAL da Fazenda Lermen',
      },
      file: ovinosPlaceholderFile,
    }),
    payload.create({
      collection: 'media',
      data: {
        alt: 'Foto meramente ilustrativa — Rebanho bovino Angus e Red Angus PO da Fazenda Lermen',
      },
      file: bovinosPlaceholderFile,
    }),
    payload.create({
      collection: 'media',
      data: {
        alt: 'Cavaleiro conduzindo o rebanho de ovinos pela estrada da Fazenda Lermen ao pôr do sol',
      },
      file: tradicaoFamiliaFile,
    }),
    payload.create({
      collection: 'media',
      data: {
        alt: 'Lavouras de arroz irrigado e soja da Fazenda Lermen',
      },
      file: agriculturaFile,
    }),
    payload.create({
      collection: 'categories',
      data: {
        title: 'Cordeiros Texel',
        slug: 'cordeiros-texel',
      },
    }),
    payload.create({
      collection: 'categories',
      data: {
        title: 'Carneiros Reprodutores',
        slug: 'carneiros-reprodutores',
      },
    }),
    payload.create({
      collection: 'categories',
      data: {
        title: 'Bovinos Angus',
        slug: 'bovinos-angus',
      },
    }),
    payload.create({
      collection: 'categories',
      data: {
        title: 'Bovinos Red Angus',
        slug: 'bovinos-red-angus',
      },
    }),
  ])

  payload.logger.info('— Criando tipos e opções de lotes...')

  const modalidadeVariantType = await payload.create({
    collection: 'variantTypes',
    data: {
      name: 'modalidade',
      label: 'Modalidade / Lote',
    },
  })

  const [individualOption, lote5Option, lote10Option] = await Promise.all([
    payload.create({
      collection: 'variantOptions',
      data: {
        label: 'Animal Individual',
        value: 'animal-individual',
        variantType: modalidadeVariantType.id,
      },
    }),
    payload.create({
      collection: 'variantOptions',
      data: {
        label: 'Lote 5 Cabeças',
        value: 'lote-5-cabecas',
        variantType: modalidadeVariantType.id,
      },
    }),
    payload.create({
      collection: 'variantOptions',
      data: {
        label: 'Lote 10 Cabeças',
        value: 'lote-10-cabecas',
        variantType: modalidadeVariantType.id,
      },
    }),
  ])

  payload.logger.info('— Criando animais e lotes...')

  const productsSeed = buildProductsData({
    categories: {
      cordeirosTexel: cordeirosTexelCategory,
      carneirosReprodutores: carneirosReprodutoresCategory,
      bovinosAngus: bovinosAngusCategory,
      bovinosRedAngus: bovinosRedAngusCategory,
    },
    images: {
      ovinos: ovinosPlaceholderImage,
      bovinos: bovinosPlaceholderImage,
    },
    modalidadeVariantType,
  })

  const [
    carneiroReal412,
    carneiroReal428,
    cordeirosTexelReal,
    touroAngusPO,
    touroRedAngusPO,
    novilhasAngusPO,
  ] = await Promise.all([
    payload.create({ collection: 'products', data: productsSeed.carneiroReal412 }),
    payload.create({ collection: 'products', data: productsSeed.carneiroReal428 }),
    payload.create({ collection: 'products', data: productsSeed.cordeirosTexelReal }),
    payload.create({ collection: 'products', data: productsSeed.touroAngusPO }),
    payload.create({ collection: 'products', data: productsSeed.touroRedAngusPO }),
    payload.create({ collection: 'products', data: productsSeed.novilhasAngusPO }),
  ])

  const [cordeiroIndividualVariant] = await Promise.all([
    payload.create({
      collection: 'variants',
      data: buildVariant({
        productID: cordeirosTexelReal.id,
        option: individualOption,
        priceInBRL: 115000,
        inventory: 25,
        title: 'Cordeiros Texel — Afixo REAL — Animal Individual',
      }),
    }),
    payload.create({
      collection: 'variants',
      data: buildVariant({
        productID: cordeirosTexelReal.id,
        option: lote5Option,
        priceInBRL: 540000,
        inventory: 6,
        title: 'Cordeiros Texel — Afixo REAL — Lote 5 Cabeças',
      }),
    }),
    payload.create({
      collection: 'variants',
      data: buildVariant({
        productID: cordeirosTexelReal.id,
        option: lote10Option,
        priceInBRL: 1020000,
        inventory: 3,
        title: 'Cordeiros Texel — Afixo REAL — Lote 10 Cabeças',
      }),
    }),
    payload.create({
      collection: 'variants',
      data: buildVariant({
        productID: novilhasAngusPO.id,
        option: individualOption,
        priceInBRL: 950000,
        inventory: 8,
        title: 'Novilhas Angus & Red Angus PO — Animal Individual',
      }),
    }),
    payload.create({
      collection: 'variants',
      data: buildVariant({
        productID: novilhasAngusPO.id,
        option: lote5Option,
        priceInBRL: 4500000,
        inventory: 2,
        title: 'Novilhas Angus & Red Angus PO — Lote 5 Cabeças',
      }),
    }),
  ])

  // Link related products sequentially to avoid circular FK row lock contention
  await payload.update({
    collection: 'products',
    id: carneiroReal412.id,
    data: { relatedProducts: [carneiroReal428.id, cordeirosTexelReal.id, touroAngusPO.id] },
  })
  await payload.update({
    collection: 'products',
    id: touroAngusPO.id,
    data: { relatedProducts: [touroRedAngusPO.id, novilhasAngusPO.id, carneiroReal412.id] },
  })

  payload.logger.info('— Criando formulário de contato e páginas...')

  const contactForm = await payload.create({
    collection: 'forms',
    depth: 0,
    data: contactFormData(),
  })

  const [aboutPage, contactPage] = await Promise.all([
    payload.create({
      collection: 'pages',
      depth: 0,
      context: { disableRevalidate: true },
      data: aboutPageData({
        heroImage,
        criouloImage: tradicaoFamiliaImage,
        agriculturaImage: agriculturaImage,
      }),
    }),
    payload.create({
      collection: 'pages',
      depth: 0,
      context: { disableRevalidate: true },
      data: contactPageData({ contactForm }),
    }),
    payload.create({
      collection: 'pages',
      depth: 0,
      context: { disableRevalidate: true },
      data: homePageData({
        heroImage,
        criouloImage: tradicaoFamiliaImage,
        agriculturaImage,
        featuredProducts: [carneiroReal412, cordeirosTexelReal, touroAngusPO],
      }),
    }),
  ])

  payload.logger.info('— Criando endereço e pedido de exemplo em BRL...')

  await payload.create({
    collection: 'addresses',
    depth: 0,
    data: {
      customer: customer.id,
      ...(baseAddressBRData as Address),
    },
  })

  const succeededTransaction = await payload.create({
    collection: 'transactions',
    data: {
      currency: 'BRL',
      customer: customer.id,
      paymentMethod: 'stripe',
      stripe: {
        customerID: 'cus_fazenda_lermen_demo',
        paymentIntentID: 'pi_fazenda_lermen_demo',
      },
      status: 'succeeded',
      billingAddress: baseAddressBRData,
    },
  })

  const completedCart = await payload.create({
    collection: 'carts',
    data: {
      customer: customer.id,
      currency: 'BRL',
      purchasedAt: new Date().toISOString(),
      subtotal: 680000,
      items: [
        {
          product: carneiroReal412.id,
          quantity: 1,
        },
      ],
    },
  })

  await payload.create({
    collection: 'orders',
    data: {
      amount: 680000,
      currency: 'BRL',
      customer: customer.id,
      shippingAddress: baseAddressBRData,
      items: [
        {
          product: carneiroReal412.id,
          quantity: 1,
        },
      ],
      status: 'completed',
      transactions: [succeededTransaction.id],
    },
  })

  await payload.create({
    collection: 'carts',
    data: {
      customer: customer.id,
      currency: 'BRL',
      items: [
        {
          product: cordeirosTexelReal.id,
          variant: cordeiroIndividualVariant.id,
          quantity: 2,
        },
      ],
    },
  })

  // Keep reference to completedCart so TypeScript doesn't flag unused
  void completedCart

  payload.logger.info('— Atualizando cabeçalho e rodapé...')

  await Promise.all([
    payload.updateGlobal({
      slug: 'header',
      context: { disableRevalidate: true },
      data: {
        navItems: [
          {
            link: {
              type: 'custom',
              label: 'Início',
              url: '/',
            },
          },
          {
            link: {
              type: 'custom',
              label: 'Loja',
              url: '/shop',
            },
          },
          {
            link: {
              type: 'reference',
              label: 'A Fazenda',
              reference: {
                relationTo: 'pages',
                value: aboutPage.id,
              },
            },
          },
          {
            link: {
              type: 'reference',
              label: 'Contato',
              reference: {
                relationTo: 'pages',
                value: contactPage.id,
              },
            },
          },
        ],
      },
    }),
    payload.updateGlobal({
      slug: 'footer',
      context: { disableRevalidate: true },
      data: {
        navItems: [
          {
            link: {
              type: 'custom',
              label: 'Loja',
              url: '/shop',
            },
          },
          {
            link: {
              type: 'reference',
              label: 'A Fazenda',
              reference: {
                relationTo: 'pages',
                value: aboutPage.id,
              },
            },
          },
          {
            link: {
              type: 'reference',
              label: 'Contato',
              reference: {
                relationTo: 'pages',
                value: contactPage.id,
              },
            },
          },
          {
            link: {
              type: 'custom',
              label: 'Admin',
              url: '/admin',
            },
          },
        ],
      },
    }),
  ])

  payload.logger.info('Banco de dados da Fazenda Lermen populado com sucesso!')
}
