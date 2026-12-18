import type React from 'react'

import { Price } from '@/components/Price'

type Props = {
  amount: number
  position?: 'bottom' | 'center'
  title: string
}

export const Label: React.FC<Props> = ({ amount, title }) => {
  return (
    <div className="@container/label absolute inset-x-0 bottom-0 p-2.5">
      <div className="flex items-center justify-between gap-2 rounded-lg bg-[#253827]/85 px-3 py-2 text-xs text-[#faf8f0] backdrop-blur-md">
        <h3 className="min-w-0 truncate leading-tight font-medium">{title}</h3>
        <Price amount={amount} className="shrink-0 font-mono font-semibold" />
      </div>
    </div>
  )
}
