import { cn } from '@/utilities/cn'
import type React from 'react'
import { RichText } from '@/components/RichText'
import type { DefaultDocumentIDType } from 'payload'
import type { ContentBlock as ContentBlockProps } from '@/payload-types'

import { CMSLink } from '../../components/Link'

export const ContentBlock: React.FC<
  ContentBlockProps & {
    id?: DefaultDocumentIDType
    className?: string
  }
> = (props) => {
  const { columns } = props

  const colsSpanClasses = {
    full: 'lg:col-span-12',
    half: 'lg:col-span-6',
    oneThird: 'lg:col-span-4',
    twoThirds: 'lg:col-span-8',
  }

  return (
    <div className="container my-16">
      <div className="grid grid-cols-4 gap-x-16 gap-y-8 lg:grid-cols-12">
        {columns &&
          columns.length > 0 &&
          columns.map((col) => {
            const { enableLink, id, link, richText, size } = col

            return (
              <div
                className={cn('col-span-4', size && colsSpanClasses[size], {
                  'md:col-span-2': size !== 'full',
                })}
                key={id ?? `${size ?? 'col'}-${link?.label ?? ''}`}
              >
                {richText ? <RichText data={richText} enableGutter={false} /> : null}

                {enableLink ? <CMSLink {...link} /> : null}
              </div>
            )
          })}
      </div>
    </div>
  )
}
