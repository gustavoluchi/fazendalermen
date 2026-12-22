'use client'

import Image from 'next/image'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Carousel,
  type CarouselApi,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from '@/components/ui/carousel'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'

const photosPerPage = 12

type Photo = { id: number; url: string; alt: string }

export function FarmGalleryCarousel({ photos }: { photos: Photo[] }) {
  const [api, setApi] = useState<CarouselApi>()
  const [active, setActive] = useState(0)
  const [thumbnailPage, setThumbnailPage] = useState(0)

  useEffect(() => {
    if (!api) return
    const syncSelection = () => setActive(api.selectedScrollSnap())
    syncSelection()
    api.on('select', syncSelection)
    api.on('reInit', syncSelection)
    return () => {
      api.off('select', syncSelection)
      api.off('reInit', syncSelection)
    }
  }, [api])

  const firstThumbnail = thumbnailPage * photosPerPage
  const thumbnails = photos.slice(firstThumbnail, firstThumbnail + photosPerPage)
  const pageCount = Math.ceil(photos.length / photosPerPage)

  return (
    <div className="container my-16">
      <Carousel aria-label="Fotos da fazenda" opts={{ loop: true }} setApi={setApi}>
        <h2 className="mb-6 pr-28 text-2xl font-medium">Fotos da fazenda</h2>
        <CarouselContent>
          {photos.map(({ id, url, alt }, index) => (
            <CarouselItem
              key={id}
              aria-label={`${index + 1} de ${photos.length}`}
              aria-hidden={index !== active}
            >
              <div className="relative h-[min(70svh,720px)] overflow-hidden rounded-xl bg-[#202e23]">
                <Image src={url} alt={alt} fill sizes="100vw" className="object-contain" />
              </div>
            </CarouselItem>
          ))}
        </CarouselContent>
        <CarouselPrevious aria-label="Foto anterior" className="top-4 right-14 left-auto size-11" />
        <CarouselNext aria-label="Próxima foto" className="top-4 right-0 size-11" />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p role="status" aria-atomic="true" className="text-sm tabular-nums">
            Foto {active + 1} de {photos.length}
            <span className="sr-only">. {photos[active]?.alt}</span>
          </p>
          {photos.length > 1 && (
            <Dialog
              onOpenChange={(open) => {
                if (open) setThumbnailPage(Math.floor(active / photosPerPage))
              }}
            >
              <DialogTrigger asChild>
                <Button type="button" variant="outline" disabled={!api}>
                  Ver miniaturas
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogTitle>Fotos da fazenda</DialogTitle>
                <DialogDescription>
                  Escolha uma miniatura para abrir a foto na galeria.
                </DialogDescription>
                {pageCount > 1 && (
                  <label className="flex flex-wrap items-center gap-2 text-sm">
                    Intervalo de fotos
                    <select
                      value={thumbnailPage}
                      onChange={(event) => setThumbnailPage(Number(event.target.value))}
                      className="border-input bg-background min-h-10 rounded-md border px-2"
                    >
                      {Array.from({ length: pageCount }, (_, index) => {
                        const start = index * photosPerPage
                        return (
                          <option key={start} value={index}>
                            {start + 1}–{Math.min(start + photosPerPage, photos.length)}
                          </option>
                        )
                      })}
                    </select>
                  </label>
                )}
                <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {thumbnails.map(({ id, url, alt }, offset) => {
                    const index = firstThumbnail + offset
                    return (
                      <li key={id}>
                        <DialogClose asChild>
                          <button
                            type="button"
                            aria-label={`Foto ${index + 1}: ${alt}`}
                            aria-current={index === active ? 'true' : undefined}
                            className="focus-visible:outline-ring aria-current:ring-primary relative block aspect-square w-full cursor-pointer overflow-hidden rounded-md aria-current:ring-2"
                            onClick={() => api?.scrollTo(index, true)}
                          >
                            <Image
                              src={url}
                              alt=""
                              fill
                              sizes="(min-width: 640px) 110px, 100px"
                              className="object-cover"
                            />
                          </button>
                        </DialogClose>
                      </li>
                    )
                  })}
                </ul>
              </DialogContent>
            </Dialog>
          )}
        </div>
      </Carousel>
    </div>
  )
}
