'use client'

import { ChevronDownIcon } from 'lucide-react'
import { usePathname, useSearchParams } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'

import type { ListItem } from '.'

import { FilterItem } from './FilterItem'

export function FilterItemDropdown({ list }: { list: ListItem[] }) {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [active, setActive] = useState('')
  const [openSelect, setOpenSelect] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) {
        setOpenSelect(false)
      }
    }

    window.addEventListener('click', handleClickOutside)
    return () => window.removeEventListener('click', handleClickOutside)
  }, [])

  useEffect(() => {
    setOpenSelect(false)
    list.forEach((listItem: ListItem) => {
      if (
        ('path' in listItem && pathname === listItem.path) ||
        ('slug' in listItem && searchParams.get('sort') === listItem.slug)
      ) {
        setActive(listItem.title)
      }
    })
  }, [pathname, list, searchParams])

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        aria-expanded={openSelect}
        className="border-input bg-card text-foreground flex w-full items-center justify-between rounded border px-4 py-2 text-sm"
        onClick={() => {
          setOpenSelect(!openSelect)
        }}
      >
        <span>{active}</span>
        <ChevronDownIcon className="h-4" />
      </button>
      {openSelect ? (
        <ul
          className="border-border bg-popover absolute z-40 w-full rounded-b-md border border-t-0 p-4 shadow-md"
        >
          {list.map((item: ListItem) => (
            <FilterItem item={item} key={item.title} />
          ))}
        </ul>
      ) : null}
    </div>
  )
}
