import { Button } from '@/components/ui/button'
import { ShoppingBag } from 'lucide-react'
import clsx from 'clsx'

export function OpenCartButton({
  className,
  quantity,
  ...rest
}: {
  className?: string
  quantity?: number
}) {
  return (
    <Button
      variant="nav"
      aria-label="Carrinho"
      size="clear"
      className={clsx('navLink relative items-end hover:cursor-pointer', className)}
      {...rest}
    >
      <ShoppingBag size={19} aria-hidden="true" />
      <span className="hidden sm:inline">Carrinho</span>

      {quantity ? (
        <>
          <span>•</span>
          <span>{quantity}</span>
        </>
      ) : null}
    </Button>
  )
}
