'use client'

import { useTheme } from '@/providers/Theme'
import { Toaster } from 'sonner'

export const SonnerProvider = ({ children }: { children?: React.ReactNode }) => {
  const { theme } = useTheme()

  return (
    <>
      {children}

      <Toaster
        position="bottom-left"
        theme={theme || 'light'}
        toastOptions={{
          classNames: {
            toast:
              '!bg-popover !text-popover-foreground !border !border-border !shadow-lg !rounded-lg',
            title: '!font-medium !text-foreground',
            description: '!text-muted-foreground',
            actionButton:
              '!bg-primary !text-primary-foreground hover:!bg-primary/90 !font-medium !rounded-md !px-3 !py-1.5 !transition-colors',
            cancelButton:
              '!bg-secondary !text-secondary-foreground hover:!bg-secondary/80 !rounded-md',
            success: '!border-primary/25 [&_[data-icon]]:!text-primary',
            error: '!border-destructive/35 [&_[data-icon]]:!text-destructive',
            warning: '!border-ring/45 [&_[data-icon]]:!text-ring',
            info: '!border-border [&_[data-icon]]:!text-primary',
          },
        }}
      />
    </>
  )
}
