const MAX_AMOUNT_CENTS = 1_000_000_000

/**
 * Parses a BRL currency input string into integer centavos.
 * Supports pt-BR thousands/decimals (`1.200,50`, `1.000`, `R$ 1.200,50`),
 * comma decimals (`1200,50`), dot decimals (`1200.50`), and plain integers (`1000`).
 */
export function parseBRLInput(raw: string): number | null {
  const cleaned = raw
    .trim()
    .replace(/^R\$\s*/i, '')
    .trim()
  if (!cleaned) return null

  let normalized: string
  if (cleaned.includes(',')) {
    if (!/^(?:\d{1,3}(?:\.\d{3})*|\d+),\d{1,2}$/.test(cleaned)) return null
    normalized = cleaned.replaceAll('.', '').replace(',', '.')
  } else if (cleaned.includes('.')) {
    if (/^\d{1,3}(?:\.\d{3})+$/.test(cleaned)) {
      normalized = cleaned.replaceAll('.', '')
    } else if (/^\d+\.\d{1,2}$/.test(cleaned)) {
      normalized = cleaned
    } else {
      return null
    }
  } else {
    if (!/^\d{1,8}$/.test(cleaned)) return null
    normalized = cleaned
  }

  const value = Number(normalized)
  if (!Number.isFinite(value)) return null
  const cents = Math.round(value * 100)
  if (!Number.isSafeInteger(cents) || cents <= 0 || cents > MAX_AMOUNT_CENTS) return null
  return cents
}

const COUNTDOWN_UNITS = [
  { size: 86_400, singular: 'dia', plural: 'dias' },
  { size: 3_600, singular: 'hora', plural: 'horas' },
  { size: 60, singular: 'minuto', plural: 'minutos' },
  { size: 1, singular: 'segundo', plural: 'segundos' },
] as const

/**
 * Formats a duration in seconds as long Brazilian Portuguese text
 * (e.g. "2 dias, 3 horas, 15 minutos e 4 segundos").
 */
export function formatAuctionCountdown(totalSeconds: number): string {
  let remaining = Number.isFinite(totalSeconds) && totalSeconds > 0 ? Math.floor(totalSeconds) : 0
  if (remaining === 0) return '0 segundos'

  const parts: string[] = []
  for (const unit of COUNTDOWN_UNITS) {
    const count = Math.floor(remaining / unit.size)
    if (count > 0) {
      parts.push(`${count} ${count === 1 ? unit.singular : unit.plural}`)
      remaining %= unit.size
    }
  }

  if (parts.length === 1) return parts[0]
  return `${parts.slice(0, -1).join(', ')} e ${parts[parts.length - 1]}`
}
