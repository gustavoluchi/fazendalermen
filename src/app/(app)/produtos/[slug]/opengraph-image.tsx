import { readFile } from 'node:fs/promises'
import path from 'node:path'
import configPromise from '@payload-config'
import { ImageResponse } from 'next/og'
import { getPayload } from 'payload'
import sharp from 'sharp'
import { latestAuctionSummaries } from '@/lib/auctions/service'
import { AVAILABILITY_LABELS } from '@/lib/livestock'
import { getOffers } from '@/lib/offers'
import type { Media } from '@/payload-types'

export const alt = 'Fazenda Lermen'
export const size = {
  width: 1200,
  height: 630,
}
export const contentType = 'image/png'

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

const BREED_LABELS: Record<string, string> = {
  texel: 'Texel',
  angus: 'Angus',
  'red-angus': 'Red Angus',
  crioulo: 'Crioulo',
}

let cachedFontPromise: Promise<Buffer> | null = null

function loadFont(): Promise<Buffer> {
  if (!cachedFontPromise) {
    cachedFontPromise = readFile(path.join(process.cwd(), 'src/fonts/Inter-Bold.ttf'))
  }
  return cachedFontPromise
}

async function loadImageDataUri(media: Media | null | undefined): Promise<string | null> {
  if (!media?.filename) return null
  try {
    const filePath = path.join(process.cwd(), 'public/media', path.basename(media.filename))
    const raw = await readFile(filePath)
    const resized = await sharp(raw)
      .resize(520, 520, { fit: 'cover', position: 'center' })
      .jpeg({ quality: 82 })
      .toBuffer()
    return `data:image/jpeg;base64,${resized.toString('base64')}`
  } catch {
    return null
  }
}

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const fontData = await loadFont()

  const payload = await getPayload({ config: configPromise })
  const result = await payload.find({
    collection: 'products',
    depth: 1,
    draft: false,
    limit: 1,
    overrideAccess: false,
    pagination: false,
    where: {
      and: [{ slug: { equals: slug } }, { _status: { equals: 'published' } }],
    },
  })

  const product = result.docs[0]
  if (!product) {
    return new ImageResponse(
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          alignItems: 'center',
          background: '#18261d',
          color: '#f7f5ef',
          fontFamily: 'Inter',
          padding: '64px',
        }}
      >
        <div
          style={{
            fontSize: 24,
            letterSpacing: '0.2em',
            color: '#c8a45d',
            marginBottom: 20,
          }}
        >
          FAZENDA LERMEN
        </div>
        <div style={{ fontSize: 52, fontWeight: 700, textAlign: 'center' }}>
          Genética Angus, Texel REAL & Crioulo GILAR
        </div>
      </div>,
      {
        ...size,
        fonts: [{ name: 'Inter', data: fontData, style: 'normal', weight: 700 }],
      },
    )
  }

  const galleryImage =
    product.gallery?.[0]?.image && typeof product.gallery[0].image === 'object'
      ? product.gallery[0].image
      : undefined
  const metaImage = typeof product.meta?.image === 'object' ? product.meta.image : undefined
  const photoDataUri = await loadImageDataUri(galleryImage ?? metaImage)

  const auctionSummary = product.auctionOnly
    ? (await latestAuctionSummaries(payload, [product.id])).get(product.id)
    : undefined

  const { low, high } = getOffers(product)
  const livestock = product.livestock
  const specs = [
    livestock?.breed ? BREED_LABELS[livestock.breed] || livestock.breed : null,
    livestock?.affix ? `Afixo ${livestock.affix}` : null,
    livestock?.tattoo || livestock?.registration || null,
    typeof livestock?.averageWeightKg === 'number' ? `${livestock.averageWeightKg} kg` : null,
  ].filter(Boolean)

  let badgeLabel = 'DISPONÍVEL'
  if (product.auctionOnly) {
    badgeLabel =
      auctionSummary?.phase === 'open'
        ? 'LEILÃO ABERTO'
        : auctionSummary?.phase === 'upcoming'
          ? 'LEILÃO EM BREVE'
          : auctionSummary?.phase === 'sold'
            ? 'ARREMATADO'
            : 'LEILÃO ONLINE'
  } else if (product.availability && product.availability !== 'available') {
    badgeLabel = AVAILABILITY_LABELS[product.availability].toUpperCase()
  }

  let priceEyebrow = ''
  let priceText = ''
  if (product.auctionOnly) {
    if (auctionSummary && auctionSummary.phase !== 'cancelled') {
      priceEyebrow = auctionSummary.amount !== null ? 'Maior lance' : 'Lance inicial'
      priceText = currency.format((auctionSummary.amount ?? auctionSummary.openingBid) / 100)
    } else {
      priceText = 'Leilão online'
    }
  } else if (low !== undefined && low !== null) {
    priceEyebrow = high !== undefined && high !== null && high !== low ? 'A partir de' : 'Valor'
    priceText = currency.format(low / 100)
  }

  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        background: '#18261d',
        color: '#f7f5ef',
        fontFamily: 'Inter',
        padding: '48px',
        gap: '44px',
        alignItems: 'center',
      }}
    >
      {photoDataUri ? (
        <div
          style={{
            width: 520,
            height: 520,
            borderRadius: 24,
            overflow: 'hidden',
            display: 'flex',
            flexShrink: 0,
            border: '2px solid rgba(200, 164, 93, 0.35)',
          }}
        >
          {/* biome-ignore lint/performance/noImgElement: next/og ImageResponse requires native img */}
          <img
            src={photoDataUri}
            alt={product.title}
            width={520}
            height={520}
            style={{ width: 520, height: 520, objectFit: 'cover' }}
          />
        </div>
      ) : null}

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          flex: 1,
          height: 520,
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <span style={{ fontSize: 20, letterSpacing: '0.18em', color: '#c8a45d' }}>
              FAZENDA LERMEN
            </span>
            <span
              style={{
                fontSize: 16,
                letterSpacing: '0.08em',
                color: '#18261d',
                background: '#c8a45d',
                padding: '6px 14px',
                borderRadius: 999,
              }}
            >
              {badgeLabel}
            </span>
          </div>

          <div
            style={{
              fontSize: photoDataUri ? 44 : 56,
              lineHeight: 1.12,
              fontWeight: 700,
              color: '#f7f5ef',
            }}
          >
            {product.title.length > 68 ? `${product.title.slice(0, 65)}...` : product.title}
          </div>

          {specs.length > 0 ? (
            <div style={{ fontSize: 24, color: '#d6d1c4' }}>{specs.join('  •  ')}</div>
          ) : null}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {priceEyebrow ? (
            <div style={{ fontSize: 20, color: '#c8a45d', letterSpacing: '0.06em' }}>
              {priceEyebrow}
            </div>
          ) : null}
          {priceText ? <div style={{ fontSize: 52, color: '#ffffff' }}>{priceText}</div> : null}
          <div style={{ fontSize: 18, color: '#9eb0a3', marginTop: 8 }}>fazendalermen.com.br</div>
        </div>
      </div>
    </div>,
    {
      ...size,
      fonts: [{ name: 'Inter', data: fontData, style: 'normal', weight: 700 }],
    },
  )
}
