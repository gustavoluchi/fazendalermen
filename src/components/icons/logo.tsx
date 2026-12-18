import clsx from 'clsx'
import type React from 'react'

export function LogoIcon(props: React.ComponentProps<'svg'>) {
  return (
    <svg
      viewBox="0 0 60 48"
      {...props}
      className={clsx('shrink-0', props.className)}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <path d="M2 25Q16 17 55 38M5 31Q16 25 47 42M10 37Q18 34 35 45M29 25Q45 18 58 24M39 29Q48 25 57 30M18 20a12 12 0 0 1 24 0M30 1v4M20 3l2 4M40 3l-2 4M12 9l4 3M48 9l-4 3M8 17l5 1M52 17l-5 1" />
    </svg>
  )
}
