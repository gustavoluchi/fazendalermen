import type { OrderStatus as StatusOptions } from '@/payload-types'
import { cn } from '@/utilities/cn'

type Props = {
  status: StatusOptions
  className?: string
}

const statusLabels: Record<NonNullable<StatusOptions>, string> = {
  pending: 'Pendente de aprovação',
  processing: 'Aprovado',
  completed: 'Concluído',
  cancelled: 'Cancelado',
  refunded: 'Reembolsado',
}

export const OrderStatus: React.FC<Props> = ({ status, className }) => {
  return (
    <div
      className={cn(
        'w-fit rounded px-2 py-0 font-mono text-xs tracking-widest uppercase',
        className,
        {
          'bg-primary/10': status === 'processing',
          'bg-success': status === 'completed',
        },
      )}
    >
      {status ? (statusLabels[status] ?? status) : null}
    </div>
  )
}
