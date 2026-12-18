import { Mail, MessageCircle, Phone } from 'lucide-react'

import { TrackedContactAnchor } from '@/components/analytics/TrackedLink'
import type { ContactChannel } from '@/lib/analytics'
import { email, phone, number, whatsappUrl } from '@/lib/farmContact'
export { whatsappUrl }

const channels: {
  channel: ContactChannel
  label: string
  value: string
  href: string
  Icon: typeof Mail
}[] = [
  { channel: 'email', label: 'E-mail', value: email, href: `mailto:${email}`, Icon: Mail },
  { channel: 'phone', label: 'Telefone', value: phone, href: `tel:+${number}`, Icon: Phone },
  { channel: 'whatsapp', label: 'WhatsApp', value: phone, href: whatsappUrl, Icon: MessageCircle },
]

export function FarmContact({ compact = false }: { compact?: boolean }) {
  return (
    <address
      className={
        compact
          ? 'mt-5 flex flex-col gap-3 text-sm not-italic'
          : 'container mt-8 flex flex-wrap gap-x-12 gap-y-5 not-italic'
      }
    >
      {channels.map(({ channel, label, value, href, Icon }) => (
        <TrackedContactAnchor
          key={label}
          channel={channel}
          placement={compact ? 'footer' : 'contact_section'}
          href={href}
          className="text-foreground flex items-center gap-3 underline-offset-4 hover:underline"
        >
          <Icon size={compact ? 16 : 21} aria-hidden="true" />
          <span className="min-w-0 wrap-anywhere">
            <span
              className={
                compact && label === 'E-mail'
                  ? 'sr-only'
                  : compact
                    ? 'mr-2'
                    : 'text-muted-foreground block text-sm'
              }
            >
              {label}
            </span>
            {value}
          </span>
        </TrackedContactAnchor>
      ))}
    </address>
  )
}
