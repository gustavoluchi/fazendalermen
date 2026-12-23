'use client'
import { FileText } from 'lucide-react'
import { Suspense, useEffect, useRef } from 'react'

import { AddToCart } from '@/components/Cart/AddToCart'
import { Price } from '@/components/Price'
import { StockIndicator } from '@/components/product/StockIndicator'
import { RichText } from '@/components/RichText'
import { trackViewItem } from '@/lib/analytics'
import type { AuctionSnapshot } from '@/lib/auctions/service'
import { AVAILABILITY_LABELS, formatAnimalAge, PREGNANCY_LABELS, SEX_LABELS } from '@/lib/livestock'
import { getOffers } from '@/lib/offers'
import { parseVideoEmbedUrl } from '@/lib/videoEmbed'
import type { Media, Product } from '@/payload-types'
import { formatDateTime } from '@/utilities/formatDateTime'
import { AuctionPanel } from './AuctionPanel'
import { ProductWhatsAppButton } from './ProductWhatsAppButton'
import { VariantSelector } from './VariantSelector'

const BREED_LABELS: Record<string, string> = {
  texel: 'Texel',
  angus: 'Angus',
  'red-angus': 'Red Angus',
  crioulo: 'Crioulo',
}

const CATEGORY_LABELS: Record<string, string> = {
  cordeiro: 'Cordeiro',
  'carneiro-reprodutor': 'Carneiro Reprodutor',
  'borrega-matriz': 'Borrega / Matriz Ovina',
  'touro-reprodutor': 'Touro Reprodutor PO',
  'novilha-matriz': 'Novilha / Matriz Bovina',
  'terneiro-lote': 'Terneiro / Lote Bovino',
}

export function ProductDescription({
  product,
  initialAuctionSnapshot,
}: {
  product: Product
  initialAuctionSnapshot?: AuctionSnapshot
}) {
  const trackedProductId = useRef<number | string | null>(null)

  useEffect(() => {
    const id = product.id ?? product.slug
    if (!id || trackedProductId.current === id) return
    trackedProductId.current = id
    trackViewItem(product)
  }, [product])

  const { low, high } = getOffers(product)
  const hasVariants = product.enableVariants
  const livestock = product.livestock
  const computedAge = formatAnimalAge(livestock?.birthDate, livestock?.ageMonths)

  const specs = [
    livestock?.breed && { label: 'Raça', value: BREED_LABELS[livestock.breed] || livestock.breed },
    livestock?.affix && { label: 'Afixo / Cabanha', value: livestock.affix },
    livestock?.animalCategory && {
      label: 'Categoria',
      value: CATEGORY_LABELS[livestock.animalCategory] || livestock.animalCategory,
    },
    livestock?.sex && { label: 'Sexo', value: SEX_LABELS[livestock.sex] || livestock.sex },
    livestock?.registration && { label: 'Registro', value: livestock.registration },
    livestock?.tattoo && { label: 'Tatuagem', value: livestock.tattoo },
    livestock?.birthDate && {
      label: 'Nascimento',
      value: formatDateTime({ date: livestock.birthDate, format: 'dd/MM/yyyy' }),
    },
    computedAge && { label: 'Idade', value: computedAge },
    typeof livestock?.averageWeightKg === 'number' && {
      label: 'Peso Médio',
      value: `${livestock.averageWeightKg} kg`,
    },
    livestock?.weighedAt && {
      label: 'Data da pesagem',
      value: formatDateTime({ date: livestock.weighedAt, format: 'dd/MM/yyyy' }),
    },
    livestock?.sire && { label: 'Pai', value: livestock.sire },
    livestock?.dam && { label: 'Mãe', value: livestock.dam },
    livestock?.pregnancyStatus &&
      livestock.pregnancyStatus !== 'nao-aplicavel' && {
        label: 'Situação de prenhez',
        value: PREGNANCY_LABELS[livestock.pregnancyStatus] || livestock.pregnancyStatus,
      },
    livestock?.reproductiveEvaluation && {
      label: 'Avaliação reprodutiva',
      value: livestock.reproductiveEvaluation,
    },
    livestock?.geneticEvaluation && {
      label: 'Avaliação genética / DEPs',
      value: livestock.geneticEvaluation,
    },
    livestock?.lineage && { label: 'Linhagem', value: livestock.lineage, wide: true },
    livestock?.pedigree && { label: 'Pedigree', value: livestock.pedigree, wide: true },
    livestock?.trainingAchievements && {
      label: 'Treinamento e conquistas',
      value: livestock.trainingAchievements,
      wide: true,
    },
  ].filter(Boolean) as { label: string; value: string; wide?: boolean }[]

  const certificates =
    livestock?.registrationCertificates?.filter(
      (cert): cert is { id?: string | null; label: string; file: Media } =>
        Boolean(cert?.file && typeof cert.file === 'object' && cert.file.url),
    ) ?? []

  const videos =
    livestock?.videos?.filter((item) => {
      const hasFile = Boolean(item?.video && typeof item.video === 'object' && item.video.url)
      const hasExternal = Boolean(item?.externalUrl?.trim())
      return hasFile || hasExternal
    }) ?? []

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {product.availability && product.availability !== 'available' ? (
            <span
              className={
                product.availability === 'sold'
                  ? 'bg-destructive text-destructive-foreground rounded-full px-2.5 py-0.5 font-mono text-xs uppercase'
                  : 'rounded-full bg-amber-600 px-2.5 py-0.5 font-mono text-xs text-white uppercase'
              }
            >
              {AVAILABILITY_LABELS[product.availability]}
            </span>
          ) : null}
          {product.featured ? (
            <span className="bg-primary text-primary-foreground rounded-full px-2.5 py-0.5 font-mono text-xs uppercase">
              Destaque
            </span>
          ) : null}
        </div>
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
          <h1 className="text-2xl font-medium">{product.title}</h1>
          <div className="text-right font-mono text-lg uppercase">
            {!product.auctionOnly && low != null && high != null && (
              <Price highestAmount={high} lowestAmount={low} />
            )}
            {!product.auctionOnly && product.negotiablePrice ? (
              <span className="text-muted-foreground block text-xs normal-case">
                Preço negociável pelo WhatsApp
              </span>
            ) : null}
          </div>
        </div>
      </div>

      {specs.length > 0 && (
        <dl className="bg-background/60 grid grid-cols-2 gap-3 rounded-lg border p-4 text-sm">
          {specs.map((spec) => (
            <div key={spec.label} className={spec.wide ? 'col-span-2' : ''}>
              <dt className="text-muted-foreground font-mono text-xs tracking-wider uppercase">
                {spec.label}
              </dt>
              <dd className="mt-0.5 font-medium whitespace-pre-line">{spec.value}</dd>
            </div>
          ))}
        </dl>
      )}

      {certificates.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-muted-foreground font-mono text-xs tracking-wider uppercase">
            Certificados de registro
          </h2>
          <ul className="space-y-1.5">
            {certificates.map((cert, index) => (
              <li key={cert.id ?? index}>
                <a
                  className="inline-flex items-center gap-2 text-sm underline underline-offset-4"
                  href={cert.file.url ?? '#'}
                  rel="noopener noreferrer"
                  target="_blank"
                >
                  <FileText className="size-4" aria-hidden="true" />
                  {cert.label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      {videos.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-muted-foreground font-mono text-xs tracking-wider uppercase">
            Vídeos
          </h2>
          <div className="space-y-3">
            {videos.map((item, index) => {
              const videoMedia =
                item.video && typeof item.video === 'object' ? item.video : undefined
              if (videoMedia?.url) {
                return (
                  <figure key={item.id ?? index} className="space-y-1">
                    {item.title ? (
                      <figcaption className="text-sm font-medium">{item.title}</figcaption>
                    ) : null}
                    {/* biome-ignore lint/a11y/useMediaCaption: Farm animal video without separate caption track */}
                    <video className="w-full rounded-lg border" controls preload="metadata">
                      <source src={videoMedia.url} type={videoMedia.mimeType ?? 'video/mp4'} />
                    </video>
                  </figure>
                )
              }
              if (item.externalUrl) {
                const embed = parseVideoEmbedUrl(item.externalUrl)
                if (embed) {
                  return (
                    <figure key={item.id ?? index} className="space-y-1">
                      {item.title ? (
                        <figcaption className="text-sm font-medium">{item.title}</figcaption>
                      ) : null}
                      <div className="aspect-video w-full overflow-hidden rounded-lg border">
                        <iframe
                          className="size-full"
                          src={embed.embedUrl}
                          title={item.title || 'Vídeo do animal'}
                          loading="lazy"
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                          allowFullScreen
                          referrerPolicy="strict-origin-when-cross-origin"
                        />
                      </div>
                    </figure>
                  )
                }
                return (
                  <a
                    key={item.id ?? index}
                    className="inline-block text-sm underline underline-offset-4"
                    href={item.externalUrl}
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    {item.title || 'Assistir vídeo do animal'}
                  </a>
                )
              }
              return null
            })}
          </div>
        </div>
      )}

      {product.description ? (
        <RichText className="" data={product.description} enableGutter={false} />
      ) : null}
      <hr />
      {product.auctionOnly ? (
        <div className="space-y-4">
          <AuctionPanel
            product={product.id}
            productTitle={product.title ?? undefined}
            slug={product.slug ?? ''}
            initialSnapshot={initialAuctionSnapshot}
          />
          <Suspense fallback={null}>
            <ProductWhatsAppButton product={product} />
          </Suspense>
        </div>
      ) : (
        <>
          {hasVariants ? (
            <>
              <Suspense fallback={null}>
                <VariantSelector product={product} />
              </Suspense>

              <hr />
            </>
          ) : null}
          <div className="flex items-center justify-between">
            <Suspense fallback={null}>
              <StockIndicator product={product} />
            </Suspense>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Suspense fallback={null}>
              <AddToCart product={product} />
            </Suspense>
            <Suspense fallback={null}>
              <ProductWhatsAppButton product={product} />
            </Suspense>
          </div>
        </>
      )}
    </div>
  )
}
