
import { LogoIcon } from '@/components/icons/logo'

export const Logo = () => {
  return (
    <span className="text-foreground inline-flex items-center gap-2 font-semibold tracking-tight">
      <LogoIcon className="size-6" />
      <span>Fazenda Lermen</span>
    </span>
  )
}
