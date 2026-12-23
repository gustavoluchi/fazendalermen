'use client'

import type { Header } from '@/payload-types'

import { CMSLink } from '@/components/Link'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { useAuth } from '@/providers/Auth'
import { MenuIcon } from 'lucide-react'
import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'

interface Props {
  menu: Header['navItems']
}

export function MobileMenu({ menu }: Props) {
  const { user } = useAuth()

  const trigger = useRef<HTMLButtonElement>(null)
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [isOpen, setIsOpen] = useState(false)

  useEffect(() => {
    const handleResize = () => {
      if (!trigger.current?.getClientRects().length) {
        setIsOpen(false)
      }
    }
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  useEffect(() => {
    if (pathname || searchParams) {
      setIsOpen(false)
    }
  }, [pathname, searchParams])

  return (
    <Sheet onOpenChange={setIsOpen} open={isOpen}>
      <SheetTrigger
        ref={trigger}
        aria-label="Abrir menu"
        className="border-border bg-card text-foreground relative flex size-11 items-center justify-center rounded-md border transition-colors"
      >
        <MenuIcon className="h-4" />
      </SheetTrigger>

      <SheetContent side="left" className="px-4">
        <SheetHeader className="px-0 pt-4 pb-0">
          <SheetTitle>Fazenda Lermen</SheetTitle>

          <SheetDescription />
        </SheetHeader>

        <div className="py-4">
          {menu?.length ? (
            <ul className="flex w-full flex-col">
              {menu.map((item) => (
                <li className="py-2" key={item.id}>
                  <CMSLink {...item.link} appearance="link" />
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        {user ? (
          <div className="mt-4">
            <h2 className="mb-4 text-xl">Minha conta</h2>
            <hr className="my-2" />
            <ul className="flex flex-col gap-2">
              <li>
                <Link href="/pedidos">Pedidos</Link>
              </li>
              <li>
                <Link href="/minha-conta/leiloes">Meus leilões</Link>
              </li>
              <li>
                <Link href="/minha-conta">Gerenciar conta</Link>
              </li>
              {Array.isArray(user.roles) && user.roles.includes('admin') ? (
                <li>
                  <Link href="/minha-conta/muse-ai">Integração Muse AI</Link>
                </li>
              ) : null}
              <li className="mt-6">
                <Button asChild variant="outline">
                  <Link href="/sair">Sair</Link>
                </Button>
              </li>
            </ul>
          </div>
        ) : (
          <div>
            <h2 className="mb-4 text-xl">Minha conta</h2>
            <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
              <Button asChild className="w-full sm:flex-1" variant="outline">
                <Link href="/entrar">Entrar</Link>
              </Button>
              <span className="text-muted-foreground text-center text-sm sm:text-base">ou</span>
              <Button asChild className="w-full sm:flex-1">
                <Link href="/criar-conta">Criar conta</Link>
              </Button>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}
