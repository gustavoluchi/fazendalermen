import type { ReactNode } from 'react'
import { Suspense } from 'react'

import { ShopFilters } from '@/components/layout/search/ShopFilters'
import { Search } from '@/components/Search'

export default function ShopLayout({ children }: { children: ReactNode }) {
  return (
    <div className="container my-6 space-y-4 pb-8 md:my-10">
      <h1 className="text-4xl font-medium">Loja</h1>
      <Suspense fallback={null}>
        <Search />
      </Suspense>
      <Suspense fallback={null}>
        <ShopFilters />
      </Suspense>
      {children}
    </div>
  )
}
