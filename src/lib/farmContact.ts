export const email = 'contato@fazendalermen.com.br'
export const phone = '(51) 99328-0193'
export const number = `55${phone.replace(/\D/g, '')}`
export const whatsappUrl = `https://wa.me/${number}`
export const whatsappLink = (message: string) =>
  `${whatsappUrl}?text=${encodeURIComponent(message)}`
