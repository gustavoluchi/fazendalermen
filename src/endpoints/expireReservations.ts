import type { Endpoint } from 'payload'

import { checkRole } from '@/access/utilities'
import { expireStaleReservations } from '@/lib/expireReservations'

export const expireReservations: Endpoint = {
  path: '/orders/expire-reservations',
  method: 'post',
  handler: async (req) => {
    if (!req.user || !checkRole(['admin'], req.user)) {
      return Response.json({ error: 'Acesso negado.' }, { status: 403 })
    }

    const result = await expireStaleReservations(req.payload)
    return Response.json(result)
  },
}
