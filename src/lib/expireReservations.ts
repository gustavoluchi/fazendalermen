import type { Payload } from 'payload'

export async function expireStaleReservations(
  payload: Payload,
  now: Date = new Date(),
): Promise<{ expiredCount: number; orderIds: Array<number | string> }> {
  const nowIso = now.toISOString()

  const stale = await payload.find({
    collection: 'orders',
    depth: 0,
    limit: 100,
    overrideAccess: true,
    where: {
      and: [
        {
          status: {
            in: ['pending', 'reserved', 'awaiting_payment'],
          },
        },
        {
          depositPaid: {
            not_equals: true,
          },
        },
        {
          reservationExpiresAt: {
            less_than_equal: nowIso,
          },
        },
      ],
    },
  })

  const orderIds: Array<number | string> = []

  for (const order of stale.docs) {
    await payload.update({
      collection: 'orders',
      id: order.id,
      data: {
        status: 'cancelled',
      },
      overrideAccess: true,
    })
    orderIds.push(order.id)
  }

  return {
    expiredCount: orderIds.length,
    orderIds,
  }
}
