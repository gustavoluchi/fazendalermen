import config from '@payload-config'
import { getPayload } from 'payload'
import { FarmGalleryCarousel } from './FarmGalleryCarousel'
import photoDescriptions from './farmPhotos.json'

const descriptions: Record<string, string> = photoDescriptions
const filenames = Object.keys(descriptions)

export async function FarmGallery() {
  const payload = await getPayload({ config })
  const { docs } = await payload.find({
    collection: 'media',
    where: { filename: { in: filenames } },
    limit: filenames.length,
    depth: 0,
    select: { filename: true, url: true, alt: true },
    overrideAccess: false,
  })

  // Follow the curated order in farmPhotos.json, even when some uploads are missing.
  const byFilename = new Map(docs.map((doc) => [doc.filename, doc]))
  const photos = filenames.flatMap((filename) => {
    const photo = byFilename.get(filename)
    if (!photo?.url) return []
    const { id, url, alt } = photo

    // The original import used numbered placeholders. Keep edited descriptions from Payload.
    const description = alt?.trim()
    const isPlaceholder = /^Fazenda Lermen\s*[—–-]\s*foto \d+ de \d+$/i.test(description ?? '')
    return [{ id, url, alt: !description || isPlaceholder ? descriptions[filename] : description }]
  })

  if (!photos.length) return null

  return <FarmGalleryCarousel photos={photos} />
}
