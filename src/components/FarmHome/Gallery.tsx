'use client'

import type { Media as Photo } from '@/payload-types'
import { Media } from '@/components/Media'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { useState } from 'react'

export function Gallery({ photos }: { photos: Photo[] }) {
  const [index, setIndex] = useState(0)
  const current = index % photos.length
  const number = (n: number) => String(n).padStart(2, '0')
  return (
    <>
      {photos.map((photo, i) => (
        <div
          key={photo.id}
          className="farm-photo"
          aria-hidden={current !== i}
          style={{ opacity: current === i ? 1 : 0 }}
        >
          <Media
            htmlElement={null}
            resource={photo}
            priority={i === 0}
            size="(max-width:760px) 1150px, 100vw"
            fill
          />
        </div>
      ))}
      {photos.length > 1 && (
        <div className="farm-controls">
          <button
            type="button"
            aria-label="Foto anterior"
            onClick={() => setIndex((current + photos.length - 1) % photos.length)}
          >
            <ArrowLeft />
          </button>
          <button
            type="button"
            aria-label="Próxima foto"
            onClick={() => setIndex((current + 1) % photos.length)}
          >
            <ArrowRight />
          </button>
          <span aria-live="polite">
            {number(current + 1)}
            <span className="sr-only">
              {' '}
              de {photos.length}. {photos[current].alt}
            </span>
          </span>
          <div>
            <i style={{ width: `${((current + 1) / photos.length) * 100}%` }} />
          </div>
          {number(photos.length)}
        </div>
      )}
    </>
  )
}
