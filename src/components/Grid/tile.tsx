import type { Media as MediaType } from '@/payload-types'

import { Media } from '@/components/Media'
import { Label } from '@/components/Grid/Label'
import clsx from 'clsx'
import type React from 'react'

type Props = {
  active?: boolean
  isInteractive?: boolean
  label?: {
    amount?: number
    badge?: string
    position?: 'bottom' | 'center'
    title: string
  }
  media: MediaType
}

export const GridTileImage: React.FC<Props> = ({
  active,
  isInteractive = true,
  label,
  ...props
}) => {
  return (
    <div
      className={clsx(
        'group bg-card hover:border-ring flex size-full items-center justify-center overflow-hidden rounded-lg border',
        {
          'border-ring border-2': active,
          'border-border': !active,
          relative: label,
        },
      )}
    >
      {props.media ? (
        <Media
          className={clsx('relative size-full object-cover', {
            'transition duration-300 ease-in-out group-hover:scale-105': isInteractive,
          })}
          height={80}
          imgClassName="h-full w-full object-cover"
          resource={props.media}
          width={80}
        />
      ) : null}
      {label ? (
        <Label
          amount={label.amount}
          badge={label.badge}
          position={label.position}
          title={label.title}
        />
      ) : null}
    </div>
  )
}
