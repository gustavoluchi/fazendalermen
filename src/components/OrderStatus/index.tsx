import { ORDER_STATUS_LABELS, type OrderStatusValue } from '@/lib/orderStatus'
import type { OrderStatus as StatusOptions } from '@/payload-types'
import { cn } from '@/utilities/cn'

type Props = {
  status: StatusOptions
  className?: string
}

export const OrderStatus: React.FC<Props> = ({ status, className }) => {
  return (
    <div
      className={cn(
        'w-fit rounded px-2 py-0 font-mono text-xs tracking-widest uppercase',
        className,
        {
          'bg-primary/10':
            status === 'processing' ||
            status === 'reserved' ||
            status === 'documentation' ||
            status === 'awaiting_pickup' ||
            status === 'in_transit',
          'bg-success': status === 'completed',
          'bg-destructive/15 text-destructive': status === 'cancelled' || status === 'refunded',
        },
      )}
    >
      {status ? (ORDER_STATUS_LABELS[status as OrderStatusValue] ?? status) : null}
    </div>
  )
}
