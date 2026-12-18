import clsx from 'clsx'
import { XIcon } from 'lucide-react'

export function CloseCart({ className }: { className?: string }) {
  return (
    <div className="border-border text-foreground relative flex size-11 items-center justify-center rounded-md border transition-colors">
      <XIcon className={clsx('h-6 transition-all ease-in-out hover:scale-110', className)} />
    </div>
  )
}
