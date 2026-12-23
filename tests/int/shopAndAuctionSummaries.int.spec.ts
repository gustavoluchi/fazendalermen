import { describe, expect, it } from 'vitest'
import type { Payload } from 'payload'
import { buyerAuctionActivity, latestAuctionSummaries } from '@/lib/auctions/service'
import type { User } from '@/payload-types'

describe('latestAuctionSummaries', () => {
  it('returns an empty map for empty product ID lists without querying', async () => {
    const fakePayload = {
      find: () => {
        throw new Error('should not be called')
      },
    } as unknown as Payload

    const result = await latestAuctionSummaries(fakePayload, [])
    expect(result.size).toBe(0)
  })

  it('aggregates latest auction per product with highest bid and bid count', async () => {
    const now = Date.now()
    const fakePayload = {
      find: async ({ collection }: { collection: string }) => {
        if (collection === 'auctions') {
          return {
            docs: [
              {
                id: 20,
                product: 1,
                status: 'scheduled',
                startsAt: new Date(now - 60_000).toISOString(),
                endsAt: new Date(now + 600_000).toISOString(),
                openingBid: 100_000,
              },
              {
                id: 10,
                product: 1,
                status: 'cancelled',
                startsAt: new Date(now - 3_600_000).toISOString(),
                endsAt: new Date(now - 1_800_000).toISOString(),
                openingBid: 50_000,
              },
              {
                id: 30,
                product: 2,
                status: 'scheduled',
                startsAt: new Date(now + 3_600_000).toISOString(),
                endsAt: new Date(now + 7_200_000).toISOString(),
                openingBid: 200_000,
              },
            ],
          }
        }
        return {
          docs: [
            { auction: 20, amount: 110_000 },
            { auction: 20, amount: 125_000 },
          ],
        }
      },
    } as unknown as Payload

    const result = await latestAuctionSummaries(fakePayload, [1, 2])
    expect(result.get(1)).toMatchObject({
      id: 20,
      phase: 'open',
      openingBid: 100_000,
      amount: 125_000,
      bidCount: 2,
    })
    expect(result.get(2)).toMatchObject({
      id: 30,
      phase: 'upcoming',
      openingBid: 200_000,
      amount: null,
      bidCount: 0,
    })
  })
})

describe('buyerAuctionActivity', () => {
  it('computes approval status and sorts active auctions first with leading state', async () => {
    const now = Date.now()
    const fakeUser = { id: 7, emailVerified: true } as User

    const fakePayload = {
      find: async ({
        collection,
        where,
      }: {
        collection: string
        where?: Record<string, unknown>
      }) => {
        if (collection === 'auction-approvals') {
          return { docs: [{ id: 1, buyer: 7, status: 'approved' }] }
        }
        if (collection === 'auction-bids' && where && 'buyer' in where) {
          return {
            docs: [
              { auction: 100, amount: 150_000, createdAt: new Date(now - 5_000).toISOString() },
              { auction: 200, amount: 300_000, createdAt: new Date(now - 10_000).toISOString() },
            ],
          }
        }
        if (collection === 'auctions') {
          return {
            docs: [
              {
                id: 100,
                product: { id: 11, title: 'Touro Angus', slug: 'touro-angus' },
                status: 'sold',
                startsAt: new Date(now - 86_400_000).toISOString(),
                endsAt: new Date(now - 3_600_000).toISOString(),
                openingBid: 100_000,
                order: { id: 55, status: 'pending' },
              },
              {
                id: 200,
                product: { id: 22, title: 'Carneiro Texel', slug: 'carneiro-texel' },
                status: 'scheduled',
                startsAt: new Date(now - 60_000).toISOString(),
                endsAt: new Date(now + 600_000).toISOString(),
                openingBid: 200_000,
                order: null,
              },
            ],
          }
        }
        return {
          docs: [
            { auction: 100, buyer: 7, amount: 150_000 },
            { auction: 200, buyer: 9, amount: 320_000 },
            { auction: 200, buyer: 7, amount: 300_000 },
          ],
        }
      },
    } as unknown as Payload

    const result = await buyerAuctionActivity(fakePayload, fakeUser)
    expect(result.approvalStatus).toBe('approved')
    expect(result.items).toHaveLength(2)
    expect(result.items[0]).toMatchObject({
      auctionId: 200,
      phase: 'open',
      leading: false,
      userHighestBid: 300_000,
      currentAmount: 320_000,
    })
    expect(result.items[1]).toMatchObject({
      auctionId: 100,
      phase: 'sold',
      leading: true,
      orderId: 55,
      orderCancelled: false,
    })
  })
})
