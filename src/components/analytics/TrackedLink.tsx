'use client'

import Link from 'next/link'
import type React from 'react'

import {
  type ContactChannel,
  type ContactPlacement,
  trackContactClick,
  trackSelectItem,
} from '@/lib/analytics'
import type { Product } from '@/payload-types'

type TrackedProductLinkProps = Omit<React.ComponentProps<typeof Link>, 'onClick'> & {
  product: Partial<Product>
  listName: string
}

export function TrackedProductLink({
  product,
  listName,
  children,
  ...linkProps
}: TrackedProductLinkProps) {
  return (
    <Link {...linkProps} onClick={() => trackSelectItem({ listName, product })}>
      {children}
    </Link>
  )
}

type TrackedContactAnchorProps = Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, 'onClick'> & {
  channel: ContactChannel
  placement: ContactPlacement
  orderId?: number | string
}

export function TrackedContactAnchor({
  channel,
  placement,
  orderId,
  children,
  href,
  ...anchorProps
}: TrackedContactAnchorProps) {
  return (
    <a
      {...anchorProps}
      href={href}
      onClick={() => trackContactClick({ channel, placement, orderId })}
    >
      {children}
    </a>
  )
}
