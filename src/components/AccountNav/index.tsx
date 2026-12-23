'use client'

import { Button } from '@/components/ui/button'
import clsx from 'clsx'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

type Props = {
  canManageMcp?: boolean
  className?: string
}

export const AccountNav: React.FC<Props> = ({ canManageMcp = false, className }) => {
  const pathname = usePathname()

  return (
    <div className={clsx(className)}>
      <ul className="flex flex-col gap-2">
        <li>
          <Button asChild variant="link">
            <Link
              href="/minha-conta"
              className={clsx('text-primary/50 hover:text-primary hover:no-underline', {
                'text-primary': pathname === '/minha-conta',
              })}
            >
              Configurações da conta
            </Link>
          </Button>
        </li>

        <li>
          <Button
            asChild
            variant="link"
            className={clsx('text-primary/50 hover:text-primary hover:no-underline', {
              'text-primary': pathname === '/pedidos' || pathname.includes('/pedidos'),
            })}
          >
            <Link href="/pedidos">Pedidos</Link>
          </Button>
        </li>

        <li>
          <Button
            asChild
            variant="link"
            className={clsx('text-primary/50 hover:text-primary hover:no-underline', {
              'text-primary':
                pathname === '/minha-conta/leiloes' || pathname.startsWith('/minha-conta/leiloes/'),
            })}
          >
            <Link href="/minha-conta/leiloes">Meus leilões</Link>
          </Button>
        </li>

        {canManageMcp ? (
          <li>
            <Button
              asChild
              variant="link"
              className={clsx('text-primary/50 hover:text-primary hover:no-underline', {
                'text-primary':
                  pathname === '/minha-conta/muse-ai' ||
                  pathname.startsWith('/minha-conta/muse-ai/'),
              })}
            >
              <Link href="/minha-conta/muse-ai">Integração Muse AI</Link>
            </Button>
          </li>
        ) : null}
      </ul>

      <hr className="w-full border-white/5" />

      <Button
        asChild
        variant="link"
        className={clsx('text-primary/50 hover:text-primary hover:no-underline', {
          'text-primary': pathname === '/sair',
        })}
      >
        <Link href="/sair">Sair</Link>
      </Button>
    </div>
  )
}
