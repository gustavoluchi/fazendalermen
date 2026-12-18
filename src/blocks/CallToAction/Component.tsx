import type React from 'react'

import type { CallToActionBlock as CTABlockProps } from '@/payload-types'
import { RichText } from '@/components/RichText'
import { CMSLink } from '@/components/Link'

export const CallToActionBlock: React.FC<
  CTABlockProps & {
    id?: string | number
    className?: string
  }
> = ({ links, richText }) => {
  return (
    <div className="container">
      <div className="bg-card border-border flex flex-col gap-8 rounded border p-4 md:flex-row md:items-center md:justify-between">
        <div className="flex max-w-3xl items-center">
          {richText ? <RichText className="mb-0" data={richText} enableGutter={false} /> : null}
        </div>
        <div className="flex flex-col gap-8">
          {(links || []).map(({ id, link }) => {
            return <CMSLink key={id ?? link.label ?? link.url} size="lg" {...link} />
          })}
        </div>
      </div>
    </div>
  )
}
