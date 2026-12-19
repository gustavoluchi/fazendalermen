const brlFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
})

export function productInquiryMessage(params: {
  title: string
  tattoo?: string | null
  variantLabel?: string | null
  priceInBRL?: number | null
}): string {
  const title = params.title.trim()
  const tattoo = params.tattoo?.trim()
  const variantLabel = params.variantLabel?.trim()

  let subject = title
  if (tattoo && !title.toLowerCase().includes(tattoo.toLowerCase())) {
    subject += ` — ${tattoo}`
  }
  if (variantLabel) {
    subject += ` (${variantLabel})`
  }

  const priceClause =
    typeof params.priceInBRL === 'number' && Number.isFinite(params.priceInBRL) && params.priceInBRL > 0
      ? `, anunciado por ${brlFormatter.format(params.priceInBRL / 100)}`
      : ''

  return `Olá! Tenho interesse em ${subject}${priceClause}. Gostaria de confirmar a disponibilidade e as condições de transporte.`
}
