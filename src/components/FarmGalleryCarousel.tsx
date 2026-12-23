'use client'

import { ChevronLeft, ChevronRight } from 'lucide-react'
import Image from 'next/image'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Carousel,
  type CarouselApi,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from '@/components/ui/carousel'

const photosPerPage = 10

type Photo = { id: number; url: string; alt: string }

export function FarmGalleryCarousel({ photos }: { photos: Photo[] }) {
  const [api, setApi] = useState<CarouselApi>()
  const [active, setActive] = useState(0)
  const [thumbnailPage, setThumbnailPage] = useState(0)

  const thumbnailList = useRef<HTMLUListElement>(null)
  const pendingFocus = useRef<number | null>(null)

  useEffect(() => {
    if (pendingFocus.current === active) {
      thumbnailList.current?.querySelector<HTMLButtonElement>('[aria-current="true"]')?.focus()
      pendingFocus.current = null
    }
  }, [active])

  useEffect(() => {
    if (!api) return
    const syncSelection = () => {
      const index = api.selectedScrollSnap()
      pendingFocus.current = thumbnailList.current?.contains(document.activeElement) ? index : null
      setActive(index)
      setThumbnailPage(Math.floor(index / photosPerPage))
    }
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
              <div className="relative h-[min(56svh,125vw)] overflow-hidden rounded-xl bg-[#202e23] sm:h-[min(70svh,720px)]">
                <Image src={url} alt={alt} fill sizes="100vw" className="object-contain" />
              </div>
            </CarouselItem>
          ))}
        </CarouselContent>
        <CarouselPrevious aria-label="Foto anterior" className="top-4 right-14 left-auto size-11" />
        <CarouselNext aria-label="Próxima foto" className="top-4 right-0 size-11" />
        <div className="my-3 flex items-center justify-between gap-2 text-sm tabular-nums">
          <p role="status" aria-atomic="true">
            Foto {active + 1} de {photos.length}
            <span className="sr-only">. {photos[active]?.alt}</span>
          </p>
          {pageCount > 1 && (
            <div className="flex items-center gap-3">
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-11 rounded-full"
                aria-label="Página anterior de miniaturas"
                disabled={thumbnailPage === 0}
                onClick={() => setThumbnailPage(thumbnailPage - 1)}
              >
                <ChevronLeft />
              </Button>
              <span aria-live="polite">
                <span className="hidden sm:inline">Miniaturas </span>
                {thumbnailPage + 1} / {pageCount}
              </span>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-11 rounded-full"
                aria-label="Próxima página de miniaturas"
                disabled={thumbnailPage === pageCount - 1}
                onClick={() => setThumbnailPage(thumbnailPage + 1)}
              >
                <ChevronRight />
              </Button>
            </div>
          )}
        </div>
        {photos.length > 1 && (
          <ul
            ref={thumbnailList}
            aria-label="Miniaturas"
            className="grid grid-cols-5 gap-2 lg:grid-cols-10"
          >
            {thumbnails.map(({ id, url, alt }, offset) => {
              const index = firstThumbnail + offset
              return (
                <li key={id}>
                  <button
                    type="button"
                    aria-label={`Foto ${index + 1}: ${alt}`}
                    aria-current={index === active ? 'true' : undefined}
                    className="focus-visible:outline-ring aria-current:ring-primary ring-offset-background relative block aspect-[4/3] w-full cursor-pointer overflow-hidden rounded-md ring-offset-2 hover:opacity-80 aria-current:ring-2"
                    onClick={() => api?.scrollTo(index, true)}
                  >
                    <Image
                      src={url}
                      alt=""
                      fill
                      sizes="(min-width: 1024px) 10vw, 20vw"
                      className="object-cover"
                    />
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </Carousel>
    </div>
  )
}
