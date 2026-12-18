'use client'
import { trackFilterCatalog } from '@/lib/analytics'
import clsx from 'clsx'
import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'

type Props = {
  href: string
  title: string
}

export function Item({ href, title }: Props) {
  const pathname = usePathname()
  const category = useSearchParams().get('category')
  const active = (category ? `${pathname}?category=${category}` : pathname) === href
  const DynamicTag = active ? 'p' : Link

  return (
    <li className="text-foreground mt-2 flex text-sm">
      <DynamicTag
        className={clsx(
          'text-primary/60 hover:bg-accent hover:text-accent-foreground w-full rounded-md px-2 py-1 font-mono text-sm uppercase',
          {
            'bg-accent text-accent-foreground': active,
          },
        )}
        href={href}
        onClick={
          active
            ? undefined
            : () => trackFilterCatalog({ filterType: 'category', filterValue: title })
        }
        prefetch={!active ? false : undefined}
      >
        {title}
      </DynamicTag>
    </li>
  )
}
