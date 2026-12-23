import Link from 'next/link'
import { Suspense } from 'react'
import { CookiePreferencesButton } from '@/components/analytics/CookiePreferencesButton'
import { FarmContact } from '@/components/FarmContact'
import { FooterMenu } from '@/components/Footer/menu'
import { LogoIcon } from '@/components/icons/logo'
import type { Footer } from '@/payload-types'
import { getCachedGlobal } from '@/utilities/getGlobals'

const { COMPANY_NAME, SITE_NAME } = process.env

export async function Footer() {
  const footer: Footer = await getCachedGlobal('footer', 1)()
  // Older seeds placed the admin link in the public footer.
  const menu = footer.navItems?.filter(({ link }) => link.url !== '/admin')
  const currentYear = new Date().getFullYear()
  const copyrightDate = 2023 + (currentYear > 2023 ? `-${currentYear}` : '')
  const skeleton = 'w-full h-6 animate-pulse rounded bg-muted'

  const copyrightName = COMPANY_NAME || SITE_NAME || 'Fazenda Lermen'

  return (
    <footer className="text-muted-foreground text-sm">
      <div className="container">
        <div className="border-border grid grid-cols-2 items-start gap-x-5 gap-y-8 border-t py-10 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)] md:gap-x-10 md:py-12 lg:gap-x-16">
          <div className="col-span-full max-w-sm space-y-3 md:col-span-1">
            <Link className="text-foreground flex w-fit items-center gap-2.5" href="/">
              <LogoIcon className="size-7 shrink-0" />
              <span className="text-base font-semibold tracking-tight">Fazenda Lermen</span>
            </Link>
            <p className="leading-relaxed">
              Empresa familiar administrada por Renato Lermen. Pecuária Angus e Red Angus PO, ovinos
              Texel afixo REAL, cavalo Crioulo afixo GILAR e agricultura de arroz e soja.
            </p>
            <FarmContact compact />
          </div>
          <Suspense
            fallback={
              <div className="flex w-full max-w-40 flex-col gap-2">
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
          <nav aria-label="Informações e políticas" className="flex flex-col items-start gap-2">
            <p className="text-foreground flex min-h-7 items-center font-medium">Informações</p>
            <Link className="underline-offset-4 hover:underline" href="/como-comprar">
              Como comprar
            </Link>
            <Link className="underline-offset-4 hover:underline" href="/perguntas-frequentes">
              Perguntas frequentes
            </Link>
            <Link className="underline-offset-4 hover:underline" href="/termos-e-condicoes">
              Termos e condições
            </Link>
            <Link className="underline-offset-4 hover:underline" href="/politica-de-privacidade">
              Política de privacidade
            </Link>
            <CookiePreferencesButton />
          </nav>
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
