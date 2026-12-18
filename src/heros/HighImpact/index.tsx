'use client'
import { useHeaderTheme } from '@/providers/HeaderTheme'
import type React from 'react'
import { useEffect } from 'react'

import type { Page } from '@/payload-types'

import { CMSLink } from '@/components/Link'
import { Media } from '@/components/Media'
import { RichText } from '@/components/RichText'

export const HighImpactHero: React.FC<Page['hero']> = ({ links, media, richText }) => {
  const { setHeaderTheme } = useHeaderTheme()

  useEffect(() => {
    setHeaderTheme('dark')
  }, [setHeaderTheme])

  return (
    <div
      className="relative -mt-[10.4rem] flex min-h-[80vh] items-center justify-center overflow-hidden text-white"
      data-theme="dark"
    >
      <div className="relative z-10 container mb-8 flex items-center justify-center pt-24">
        <div className="max-w-146 md:text-center">
          {richText ? <RichText className="mb-6" data={richText} enableGutter={false} /> : null}
          {Array.isArray(links) && links.length > 0 && (
            <ul className="flex gap-4 md:justify-center">
              {links.map(({ id, link }) => {
                return (
                  <li key={id ?? link.label ?? link.url}>
                    <CMSLink {...link} />
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>
      <div className="absolute inset-0 select-none">
        {media && typeof media === 'object' && (
          <Media
            fill
            htmlElement={null}
            imgClassName="object-cover"
            priority
            resource={media}
          />
        )}
        <div className="absolute inset-0 bg-black/45" />
      </div>
    </div>
  )
}
