const ddd = /^(?:1[1-9]|2[12478]|3[1-578]|4[1-69]|5[1345]|6[1-9]|7[134579]|8[1-9]|9[1-9])$/

export const phoneError = 'Informe um celular com DDD e 9 dígitos, como (51) 91234-5678.'

export function normalizeBuyerPhone(value: string) {
  const match = /^(?:\+55 *)?(?:\((\d{2})\)|(\d{2})) *9 *(\d{4})[ -]?(\d{4})$/.exec(value.trim())
  if (!match) return null
  const area = match[1] || match[2]
  return ddd.test(area) ? `(${area}) 9${match[3]}-${match[4]}` : null
}
