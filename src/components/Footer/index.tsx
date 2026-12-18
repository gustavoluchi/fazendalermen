import { FarmContact } from '@/components/FarmContact'
import type { Footer } from '@/payload-types'

import { FooterMenu } from '@/components/Footer/menu'
import { ThemeSelector } from '@/providers/Theme/ThemeSelector'
import { getCachedGlobal } from '@/utilities/getGlobals'
import Link from 'next/link'
import { Suspense } from 'react'
import { LogoIcon } from '@/components/icons/logo'

const { COMPANY_NAME, SITE_NAME } = process.env

export async function Footer() {
  const footer: Footer = await getCachedGlobal('footer', 1)()
  const menu = footer.navItems || []
  const currentYear = new Date().getFullYear()
  const copyrightDate = 2023 + (currentYear > 2023 ? `-${currentYear}` : '')
  const skeleton = 'w-full h-6 animate-pulse rounded bg-muted'

  const copyrightName = COMPANY_NAME || SITE_NAME || 'Fazenda Lermen'

  return (
    <footer className="text-muted-foreground text-sm">
      <div className="container">
        <div className="border-border flex w-full flex-col gap-6 border-t py-12 text-sm md:flex-row md:gap-12">
          <div className="max-w-xs space-y-2">
            <Link className="text-foreground flex items-center gap-2.5 md:pt-1" href="/">
              <LogoIcon className="size-7" />
              <span className="text-base font-semibold tracking-tight">Fazenda Lermen</span>
            </Link>
            <p className="text-muted-foreground text-xs leading-relaxed">
              Empresa familiar administrada por Renato Lermen. Pecuária Angus e Red Angus PO, ovinos
              Texel afixo REAL, cavalo Crioulo afixo GILAR e agricultura de arroz e soja.
            </p>
            <FarmContact compact />
          </div>
          <Suspense
            fallback={
              <div className="flex h-[188px] w-[200px] flex-col gap-2">
                <div className={skeleton} />
                <div className={skeleton} />
                <div className={skeleton} />
                <div className={skeleton} />
                <div className={skeleton} />
                <div className={skeleton} />
              </div>
            }
          >
            <FooterMenu menu={menu} />
          </Suspense>
          <div className="flex flex-col items-end gap-4 md:ml-auto">
            <ThemeSelector />
          </div>
        </div>
      </div>
      <div className="border-border border-t py-6 text-sm">
        <div className="container mx-auto flex w-full flex-col items-center gap-1 md:flex-row md:gap-0">
          <p>
            &copy; {copyrightDate} {copyrightName}. Todos os direitos reservados.
          </p>
          <hr className="border-border mx-4 hidden h-4 w-px border-l md:inline-block" />
          <p>Angus &amp; Red Angus PO • Texel REAL • Crioulo GILAR • Arroz &amp; Soja</p>
        </div>
      </div>
    </footer>
  )
}
