'use client'

import { ChevronDown, SlidersHorizontal } from 'lucide-react'
import { useRouter, useSearchParams } from 'next/navigation'
import { sorting } from '@/lib/constants'
import { createUrl } from '@/utilities/createUrl'

const availabilityOptions = [
  { value: '', label: 'Todos' },
  { value: 'available', label: 'Disponíveis' },
  { value: 'auction', label: 'Leilões online' },
  { value: 'reserved', label: 'Reservados' },
  { value: 'featured', label: 'Destaques' },
  { value: 'sold', label: 'Histórico de vendidos' },
]

const selectClass =
  'border-input bg-background text-foreground min-h-10 w-full rounded-md border px-3 text-base md:text-sm'

export function ShopFilterControls({
  categories,
}: {
  categories: { id: number; title: string }[]
}) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const category = categories.find(({ id }) => String(id) === searchParams.get('category'))
  const availability = availabilityOptions.find(
    ({ value }) =>
      value ===
      (searchParams.get('auction') === 'true'
        ? 'auction'
        : searchParams.get('featured') === 'true'
          ? 'featured'
          : searchParams.get('availability')),
  )
  const sort = sorting.find(({ slug }) => slug === searchParams.get('sort'))
  const activeLabels = [
    category?.title,
    availability?.value && availability.label,
    sort?.slug && sort.title,
  ].filter(Boolean)

  function updateFilter(field: 'availability' | 'category' | 'sort', value: string) {
    const params = new URLSearchParams(searchParams)
    params.delete(field)
    if (field === 'availability') {
      params.delete('featured')
      params.delete('auction')
    }
    if (value === 'featured' && field === 'availability') params.set('featured', 'true')
    else if (value === 'auction' && field === 'availability') params.set('auction', 'true')
    else if (value) params.set(field, value)
    router.push(createUrl('/loja', params), { scroll: false })
  }

  return (
    <details className="group border-border rounded-lg border">
      <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 text-sm [&::-webkit-details-marker]:hidden">
        <SlidersHorizontal aria-hidden="true" className="size-4" />
        <span className="font-medium">Filtros e ordenação</span>
        <ChevronDown aria-hidden="true" className="ml-auto size-4 group-open:rotate-180" />
        {activeLabels.length > 0 && (
          <span className="text-foreground w-full text-xs sm:order-0 sm:w-auto sm:flex-1">
            {activeLabels.join(' · ')}
          </span>
        )}
      </summary>
      <div className="border-border grid gap-3 border-t p-3 sm:grid-cols-3">
        {categories.length > 0 && (
          <label className="grid content-start gap-1 text-sm">
            Categoria
            <select
              className={selectClass}
              value={category ? String(category.id) : ''}
              onChange={(event) => updateFilter('category', event.target.value)}
            >
              <option value="">Todas as categorias</option>
              {categories.map(({ id, title }) => (
                <option key={id} value={id}>
                  {title}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="grid content-start gap-1 text-sm">
          Disponibilidade
          <select
            className={selectClass}
            value={availability?.value ?? ''}
            onChange={(event) => updateFilter('availability', event.target.value)}
          >
            {availabilityOptions.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="grid content-start gap-1 text-sm">
          Ordenar por
          <select
            className={selectClass}
            value={sort?.slug ?? ''}
            onChange={(event) => updateFilter('sort', event.target.value)}
          >
            {sorting.map(({ slug, title }) => (
              <option key={title} value={slug ?? ''}>
                {title}
              </option>
            ))}
          </select>
        </label>
      </div>
    </details>
  )
}
