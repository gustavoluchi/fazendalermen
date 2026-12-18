'use client'
import { CMSLink } from '@/components/Link'
import { Cart } from '@/components/Cart'
import { OpenCartButton } from '@/components/Cart/OpenCart'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/providers/Auth'
import { storefrontPath } from '@/utilities/storefrontPaths'
import Link from 'next/link'
import { Suspense } from 'react'

import { MobileMenu } from './MobileMenu'
import type { Header } from 'src/payload-types'

import { LogoIcon } from '@/components/icons/logo'
import { UserRound } from 'lucide-react'
import { usePathname } from 'next/navigation'
import { cn } from '@/utilities/cn'

type Props = {
  header: Header
}

export function HeaderClient({ header }: Props) {
  const publicLinks = header.navItems?.filter(({ link }) => link.url !== '/admin')
  const links: Header['navItems'] = publicLinks?.length
    ? publicLinks
    : [
        ['Início', '/'],
        ['Loja', '/loja'],
        ['A Fazenda', '/a-fazenda'],
        ['Contato', '/contato'],
      ].map(([label, url]) => ({ id: url, link: { label, url } }))
  const pathname = usePathname()
  const { user } = useAuth()
  const isAdmin = user?.roles?.includes('admin')
  const menu = isAdmin
    ? [...links, { id: 'admin', link: { label: 'Painel administrativo', url: '/admin' } }]
    : links

  if (pathname === '/' || pathname === '/home')
    return (
      <nav className="farm-nav">
        <div className="farm-toggle">
          <Suspense>
            <MobileMenu menu={menu} />
          </Suspense>
        </div>
        <Link className="farm-brand" href="/">
          <LogoIcon className="w-[55px]" />
          <span>
            <small>Fazenda</small>Lermen
          </span>
        </Link>
        <div className={cn('farm-links', isAdmin && 'farm-links-admin')}>
          {menu.map((item) => (
            <CMSLink
              key={item.id}
              {...item.link}
              appearance="inline"
              className={item.link.url === '/' ? 'current' : ''}
            />
          ))}
        </div>
        <div className="farm-tools">
          <Link href={user ? '/minha-conta' : '/entrar'}>
            <UserRound size={19} />
            {user ? 'Minha conta' : 'Entrar'}
          </Link>
          <Suspense fallback={<OpenCartButton />}>
            <Cart />
          </Suspense>
        </div>
      </nav>
    )
  return (
    <div className="relative z-20 border-b">
      <nav className="container flex items-center justify-between pt-2 md:items-end">
        <div className={cn('flex-none', isAdmin ? 'xl:hidden' : 'lg:hidden')}>
          <Suspense fallback={null}>
            <MobileMenu menu={menu} />
          </Suspense>
        </div>
        <div className="flex min-w-0 flex-1 items-center justify-between md:items-end">
          <div className="flex flex-1 items-end gap-6">
            <Link
              className="flex w-full shrink-0 items-center justify-center gap-2.5 py-4 md:w-auto"
              href="/"
            >
              <LogoIcon className="size-7" />
              <span className="text-base font-semibold tracking-tight whitespace-nowrap">
                Fazenda Lermen
              </span>
            </Link>
            {menu.length ? (
              <ul
                className={cn('hidden items-center gap-4 text-sm', isAdmin ? 'xl:flex' : 'lg:flex')}
              >
                {menu.map((item) => (
                  <li key={item.id}>
                    <CMSLink
                      {...item.link}
                      size={'clear'}
                      className={cn('navLink relative', {
                        active:
                          item.link.url && item.link.url !== '/'
                            ? pathname.includes(storefrontPath(item.link.url))
                            : false,
                      })}
                      appearance="nav"
                    />
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          <div className="flex items-end justify-end gap-4">
            <Button
              asChild
              variant="nav"
              size="clear"
              className={cn(
                'navLink relative hidden whitespace-nowrap',
                isAdmin ? 'xl:inline-flex' : 'lg:inline-flex',
                {
                  active: user
                    ? pathname.startsWith('/minha-conta')
                    : pathname.startsWith('/entrar'),
                },
              )}
            >
              <Link href={user ? '/minha-conta' : '/entrar'}>
                {user ? 'Minha conta' : 'Entrar'}
              </Link>
            </Button>
            <Suspense fallback={<OpenCartButton />}>
              <Cart />
            </Suspense>
          </div>
        </div>
      </nav>
    </div>
  )
}
