import clsx from 'clsx'
import Image from 'next/image'

export function LogoIcon({ className }: { className?: string }) {
  return (
    <Image
      alt=""
      className={clsx('h-auto shrink-0', className)}
      height={55}
      src="/simbolo-lermen.svg"
      unoptimized
      width={55}
    />
  )
}
