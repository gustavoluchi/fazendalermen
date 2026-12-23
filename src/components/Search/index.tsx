'use client'

import { SearchIcon } from 'lucide-react'
import { useRouter, useSearchParams } from 'next/navigation'
import type React from 'react'
import { trackSearch } from '@/lib/analytics'
import { cn } from '@/utilities/cn'
import { createUrl } from '@/utilities/createUrl'

type Props = {
  className?: string
}

export const Search: React.FC<Props> = ({ className }) => {
  const router = useRouter()
  const searchParams = useSearchParams()

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()

    const val = e.target as HTMLFormElement
    const search = val.search as HTMLInputElement
    const newParams = new URLSearchParams(searchParams.toString())

    const query = search.value.trim()
    if (query) {
      newParams.set('q', query)
      trackSearch(query)
    } else {
      newParams.delete('q')
    }
    newParams.delete('page')

    router.push(createUrl('/loja', newParams), { scroll: false })
  }

  return (
    <form className={cn('relative w-full', className)} onSubmit={onSubmit}>
      <input
        autoComplete="off"
        className="border-input bg-card text-foreground placeholder:text-muted-foreground min-h-11 w-full rounded-lg border px-4 pr-12 text-base md:text-sm"
        defaultValue={searchParams?.get('q') || ''}
        key={searchParams?.get('q')}
        aria-label="Buscar produtos"
        name="search"
        placeholder="Buscar por nome, tatuagem, registro ou genealogia..."
        type="text"
      />
      <button
        type="submit"
        aria-label="Buscar"
        className="absolute inset-y-0 right-0 grid w-11 cursor-pointer place-items-center rounded-r-lg"
      >
        <SearchIcon aria-hidden="true" className="size-4" />
      </button>
    </form>
  )
}
