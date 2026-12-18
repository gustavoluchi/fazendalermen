import type React from 'react'

import type { Page } from '@/payload-types'

import { CMSLink } from '@/components/Link'
import { Media } from '@/components/Media'
import { RichText } from '@/components/RichText'

export const MediumImpactHero: React.FC<Page['hero']> = ({ links, media, richText }) => {
  const actions = links?.filter(
    ({ link }) => !(link.url === '/contato' && link.label === 'Agendar visita'),
  )

  return (
    <div className="">
      <div className="container mb-8">
        {richText ? <RichText className="mb-6" data={richText} enableGutter={false} /> : null}

        {actions && actions.length > 0 && (
          <ul className="flex gap-4">
            {actions.map(({ id, link }) => {
              return (
                <li key={id ?? link.label ?? link.url}>
                  <CMSLink {...link} />
                </li>
              )
            })}
          </ul>
        )}
      </div>
      <div className="container">
        {media && typeof media === 'object' && (
          <div>
            <Media
              className="relative -mx-4 aspect-3/2 overflow-hidden md:-mx-8 2xl:-mx-16"
              fill
              imgClassName="object-cover object-center"
              priority
              resource={media}
            />
            {media?.caption ? (
              <div className="mt-3">
                <RichText data={media.caption} enableGutter={false} />
              </div>
            ) : null}
          </div>
        )}
      </div>
    </div>
  )
}
