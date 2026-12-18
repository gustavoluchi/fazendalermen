import config from '@payload-config'
import Image from 'next/image'
import { getPayload } from 'payload'
import filenames from './farmPhotos.json'
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from './ui/carousel'

export async function FarmGallery() {
  const payload = await getPayload({ config })
  const { docs } = await payload.find({
    collection: 'media',
    where: { filename: { in: filenames } },
    sort: 'filename',
    limit: filenames.length,
    depth: 0,
    overrideAccess: false,
  })
  if (!docs.length) return null

  return (
    <div className="container my-16">
      <Carousel aria-label="Fotos da fazenda" opts={{ loop: true }}>
        <h2 className="mb-6 pr-28 text-2xl font-medium">Fotos da fazenda</h2>
        <CarouselContent>
          {docs.map(
            ({ id, url, alt }, index) =>
              url && (
                <CarouselItem key={id} aria-label={`${index + 1} de ${docs.length}`}>
                  <div className="relative h-[min(70svh,720px)] overflow-hidden rounded-xl bg-[#202e23]">
                    <Image src={url} alt={alt} fill sizes="100vw" className="object-contain" />
                    <span className="absolute right-4 bottom-4 rounded-full bg-black/60 px-3 py-1 text-sm text-white tabular-nums">
                      {index + 1} / {docs.length}
                    </span>
                  </div>
                </CarouselItem>
              ),
          )}
        </CarouselContent>
        <CarouselPrevious aria-label="Foto anterior" className="top-4 right-14 left-auto size-11" />
        <CarouselNext aria-label="Próxima foto" className="top-4 right-0 size-11" />
      </Carousel>
    </div>
  )
}
