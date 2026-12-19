import Link from 'next/link'
import type React from 'react'
import { Suspense } from 'react'

import { Categories } from '@/components/layout/search/Categories'
import { FilterList } from '@/components/layout/search/filter'
import { Search } from '@/components/Search'
import { sorting } from '@/lib/constants'

export default function ShopLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={null}>
      <div className="container my-16 flex flex-col gap-8 pb-4">
        <Search className="mb-8" />

        <div className="flex flex-col items-start justify-between gap-16 md:flex-row md:gap-4">
          <div className="flex w-full flex-none basis-1/5 flex-col gap-4 md:gap-8">
            <Categories />
            <nav aria-label="Disponibilidade">
              <h3 className="text-muted-foreground mb-2 font-mono text-xs tracking-wider uppercase">
                Disponibilidade
              </h3>
              <ul className="space-y-1.5 text-sm">
                <li>
                  <Link className="underline-offset-4 hover:underline" href="/loja">
                    Todos
                  </Link>
                </li>
                <li>
                  <Link
                    className="underline-offset-4 hover:underline"
                    href="/loja?availability=available"
                  >
                    Disponíveis
                  </Link>
                </li>
                <li>
                  <Link className="underline-offset-4 hover:underline" href="/loja?featured=true">
                    Destaques
                  </Link>
                </li>
                <li>
                  <Link
                    className="underline-offset-4 hover:underline"
                    href="/loja?availability=sold"
                  >
                    Histórico de vendidos
                  </Link>
                </li>
              </ul>
            </nav>
            <FilterList list={sorting} title="Ordenar por" />
          </div>
          <div className="min-h-screen w-full">{children}</div>
        </div>
      </div>
    </Suspense>
  )
}
