import 'dotenv/config'
import { getPayload } from 'payload'

import { expireStaleReservations } from '@/lib/expireReservations'
import config from '../src/payload.config'

async function main() {
  const payload = await getPayload({ config })
  const result = await expireStaleReservations(payload)
  console.log(
    `Reservas expiradas canceladas: ${result.expiredCount}${
      result.orderIds.length ? ` (IDs: ${result.orderIds.join(', ')})` : ''
    }`,
  )
  process.exit(0)
}

main().catch((error) => {
  console.error('Erro ao expirar reservas:', error)
  process.exit(1)
})
