export const AVAILABILITY_VALUES = ['available', 'reserved', 'sold'] as const
export type AvailabilityValue = (typeof AVAILABILITY_VALUES)[number]

export const AVAILABILITY_LABELS: Record<AvailabilityValue, string> = {
  available: 'Disponível',
  reserved: 'Reservado',
  sold: 'Vendido',
}

export const SEX_VALUES = ['macho', 'femea', 'misto'] as const
export type SexValue = (typeof SEX_VALUES)[number]

export const SEX_LABELS: Record<SexValue, string> = {
  macho: 'Macho',
  femea: 'Fêmea',
  misto: 'Lote misto',
}

export const PREGNANCY_VALUES = ['nao-aplicavel', 'prenhe', 'vazia', 'exposta'] as const
export type PregnancyValue = (typeof PREGNANCY_VALUES)[number]

export const PREGNANCY_LABELS: Record<PregnancyValue, string> = {
  'nao-aplicavel': 'Não aplicável',
  prenhe: 'Prenhe',
  vazia: 'Vazia',
  exposta: 'Exposta / Em cobertura',
}

export function formatAnimalAge(
  birthDate?: string | null,
  fallbackAgeMonths?: number | null,
  now: Date = new Date(),
): string | null {
  let totalMonths: number | null = null

  if (birthDate) {
    const birth = new Date(birthDate)
    if (!Number.isNaN(birth.getTime()) && birth <= now) {
      let months =
        (now.getUTCFullYear() - birth.getUTCFullYear()) * 12 +
        (now.getUTCMonth() - birth.getUTCMonth())
      if (now.getUTCDate() < birth.getUTCDate()) {
        months -= 1
      }
      totalMonths = Math.max(0, months)
    }
  }

  if (totalMonths === null && typeof fallbackAgeMonths === 'number' && fallbackAgeMonths >= 0) {
    totalMonths = Math.floor(fallbackAgeMonths)
  }

  if (totalMonths === null) return null

  const years = Math.floor(totalMonths / 12)
  const months = totalMonths % 12

  if (years === 0) {
    return months === 1 ? '1 mês' : `${months} meses`
  }

  const yearPart = years === 1 ? '1 ano' : `${years} anos`
  if (months === 0) return yearPart
  const monthPart = months === 1 ? '1 mês' : `${months} meses`
  return `${yearPart} e ${monthPart}`
}

export function effectiveInventory(
  item: { inventory?: number | null; headCount?: number | null },
  herdTotalHeads?: number | null,
): number {
  const localInventory = Math.max(0, item.inventory ?? 0)
  if (typeof herdTotalHeads !== 'number') {
    return localInventory
  }
  const headsPerUnit = Math.max(1, Math.floor(item.headCount ?? 1))
  const herdUnits = Math.floor(Math.max(0, herdTotalHeads) / headsPerUnit)
  return Math.min(localInventory, herdUnits)
}
