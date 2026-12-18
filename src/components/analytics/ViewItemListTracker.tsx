'use client'

import { useEffect, useRef } from 'react'

import { trackViewItemList } from '@/lib/analytics'
import type { Product } from '@/payload-types'

type Props = {
  listId: string
  listName: string
  products: Partial<Product>[]
}

export function ViewItemListTracker({ listId, listName, products }: Props) {
  const lastTrackedKey = useRef<string | null>(null)
  const key = `${listId}:${products.map((p) => p.id ?? p.slug).join(',')}`

  useEffect(() => {
    if (!products.length || lastTrackedKey.current === key) return
    lastTrackedKey.current = key
    trackViewItemList({ listId, listName, products })
  }, [key, listId, listName, products])

  return null
}
