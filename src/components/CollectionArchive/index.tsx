import { cn } from '@/utilities/cn'
import type React from 'react'

import type { Product } from '@/payload-types'

/* import { Card } from '../Card' */

export type Props = {
  posts: Product[]
}

export const CollectionArchive: React.FC<Props> = (props) => {
  const { posts } = props

  return (
    <div className={cn('container')}>
      <div>
        <div className="grid grid-cols-4 gap-4 sm:grid-cols-8 lg:grid-cols-12 lg:gap-8 xl:gap-x-8">
          {posts?.map((result) => {
            if (typeof result === 'object' && result !== null) {
              return (
                <div className="col-span-4" key={result.id}>
                  {/* <Card className="h-full" doc={result} relationTo="posts" showCategories /> */}
                </div>
              )
            }

            return null
          })}
        </div>
      </div>
    </div>
  )
}
