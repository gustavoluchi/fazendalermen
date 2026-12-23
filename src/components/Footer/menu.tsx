import { CMSLink } from '@/components/Link'
import type { Footer } from '@/payload-types'

interface Props {
  menu: Footer['navItems']
}

export function FooterMenu({ menu }: Props) {
  if (!menu?.length) return null

  return (
    <nav aria-label="Navegação do rodapé" className="space-y-2">
      <p className="text-foreground flex min-h-7 items-center font-medium">Navegação</p>
      <ul className="space-y-2">
        {menu.map((item) => {
          return (
            <li key={item.id}>
              <CMSLink {...item.link} className="underline-offset-4 hover:underline" />
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
