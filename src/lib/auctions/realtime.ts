import type { Payload } from 'payload'

import { AUCTION_EVENTS_CHANNEL, type AuctionNotifyPayload } from './notify'
import { auctionSnapshot, latestAuction } from './service'

export type AuctionStreamSubscriber = {
  productId: number
  userId: number | null
  send: (event: string, data: unknown) => void
}

type PgNotification = {
  channel: string
  payload?: string
}

type PgListenClient = {
  query: (text: string, values?: unknown[]) => Promise<unknown>
  on: (event: string, listener: (...args: unknown[]) => void) => void
  removeListener: (event: string, listener: (...args: unknown[]) => void) => void
  release: (destroy?: boolean | Error) => void
}

type PgListenPool = {
  connect: () => Promise<PgListenClient>
}

const IDLE_RELEASE_MS = 5_000
const RECONNECT_BASE_MS = 1_000
const RECONNECT_MAX_MS = 30_000

function parseNotification(raw: string | undefined): AuctionNotifyPayload | null {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as Partial<AuctionNotifyPayload>
    if (parsed.type === 'approval') {
      return typeof parsed.buyerId === 'number' && Number.isSafeInteger(parsed.buyerId)
        ? { type: 'approval', buyerId: parsed.buyerId }
        : null
    }
    if (
      (parsed.type === 'bid' || parsed.type === 'settled' || parsed.type === 'auction') &&
      typeof parsed.productId === 'number' &&
      Number.isSafeInteger(parsed.productId) &&
      typeof parsed.auctionId === 'number' &&
      Number.isSafeInteger(parsed.auctionId)
    ) {
      return {
        type: parsed.type,
        productId: parsed.productId,
        auctionId: parsed.auctionId,
      }
    }
    return null
  } catch {
    return null
  }
}

export class AuctionEventHub {
  private productSubscribers = new Map<number, Set<AuctionStreamSubscriber>>()
  private buyerSubscribers = new Map<number, Set<AuctionStreamSubscriber>>()
  private listenClient: PgListenClient | null = null
  private connecting: Promise<void> | null = null
  private idleReleaseTimer: ReturnType<typeof setTimeout> | null = null
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private reconnectAttempts = 0
  private payloadRef: Payload | null = null
  private inFlightProducts = new Set<number>()
  private pendingProducts = new Map<
    number,
    { type: 'bid' | 'settled' | 'auction'; auctionId: number }
  >()
  private readonly handleNotificationBound = (msg: unknown) => {
    this.handleNotification(msg as PgNotification)
  }
  private readonly handleDisconnectBound = (err?: unknown) => {
    this.handleDisconnect(err)
  }

  private totalSubscribers(): number {
    let count = 0
    for (const set of this.productSubscribers.values()) count += set.size
    return count
  }

  private getPool(): PgListenPool | undefined {
    if (!this.payloadRef) return undefined
    return (this.payloadRef.db as unknown as { pool?: PgListenPool }).pool
  }

  async subscribe(payload: Payload, subscriber: AuctionStreamSubscriber): Promise<() => void> {
    this.payloadRef = payload
    this.clearIdleRelease()

    let productSet = this.productSubscribers.get(subscriber.productId)
    if (!productSet) {
      productSet = new Set()
      this.productSubscribers.set(subscriber.productId, productSet)
    }
    productSet.add(subscriber)

    if (subscriber.userId !== null) {
      let buyerSet = this.buyerSubscribers.get(subscriber.userId)
      if (!buyerSet) {
        buyerSet = new Set()
        this.buyerSubscribers.set(subscriber.userId, buyerSet)
      }
      buyerSet.add(subscriber)
    }

    await this.ensureListening()

    let unsubscribed = false
    return () => {
      if (unsubscribed) return
      unsubscribed = true

      const currentProductSet = this.productSubscribers.get(subscriber.productId)
      if (currentProductSet) {
        currentProductSet.delete(subscriber)
        if (currentProductSet.size === 0) {
          this.productSubscribers.delete(subscriber.productId)
        }
      }

      if (subscriber.userId !== null) {
        const currentBuyerSet = this.buyerSubscribers.get(subscriber.userId)
        if (currentBuyerSet) {
          currentBuyerSet.delete(subscriber)
          if (currentBuyerSet.size === 0) {
            this.buyerSubscribers.delete(subscriber.userId)
          }
        }
      }

      if (this.totalSubscribers() === 0) {
        this.scheduleIdleRelease()
      }
    }
  }

  private clearIdleRelease(): void {
    if (this.idleReleaseTimer) {
      clearTimeout(this.idleReleaseTimer)
      this.idleReleaseTimer = null
    }
  }

  private clearReconnect(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
  }

  private scheduleIdleRelease(): void {
    this.clearIdleRelease()
    this.idleReleaseTimer = setTimeout(() => {
      this.idleReleaseTimer = null
      if (this.totalSubscribers() === 0) {
        void this.releaseClient(false)
      }
    }, IDLE_RELEASE_MS)
    this.idleReleaseTimer.unref?.()
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer || this.totalSubscribers() === 0) return
    const delay = Math.min(RECONNECT_BASE_MS * 2 ** this.reconnectAttempts, RECONNECT_MAX_MS)
    this.reconnectAttempts += 1
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      if (this.totalSubscribers() === 0) return
      void this.ensureListening(true)
    }, delay)
    this.reconnectTimer.unref?.()
  }

  private async ensureListening(isReconnect = false): Promise<void> {
    if (this.listenClient) return
    if (this.connecting !== null) return this.connecting

    const pool = this.getPool()
    if (!pool || typeof pool.connect !== 'function') return

    const connectPromise = (async () => {
      let client: PgListenClient | null = null
      try {
        client = await pool.connect()
        if (this.totalSubscribers() === 0) {
          client.release()
          return
        }
        client.on('notification', this.handleNotificationBound)
        client.on('error', this.handleDisconnectBound)
        client.on('end', this.handleDisconnectBound)
        await client.query(`LISTEN ${AUCTION_EVENTS_CHANNEL}`)
        this.listenClient = client
        this.reconnectAttempts = 0
        this.clearReconnect()

        if (isReconnect) {
          this.broadcastResync()
        }
      } catch (error) {
        if (client) {
          client.removeListener('notification', this.handleNotificationBound)
          client.removeListener('error', this.handleDisconnectBound)
          client.removeListener('end', this.handleDisconnectBound)
          try {
            client.release(true)
          } catch {
            // Ignore double-release errors
          }
        }
        this.payloadRef?.logger.warn({
          event: 'auction.listen_connect_failed',
          channel: AUCTION_EVENTS_CHANNEL,
          err: error,
        })
        this.scheduleReconnect()
      } finally {
        this.connecting = null
      }
    })()

    this.connecting = connectPromise
    return connectPromise
  }

  private handleDisconnect(err?: unknown): void {
    const client = this.listenClient
    if (!client) return
    this.listenClient = null
    client.removeListener('notification', this.handleNotificationBound)
    client.removeListener('error', this.handleDisconnectBound)
    client.removeListener('end', this.handleDisconnectBound)
    try {
      client.release(true)
    } catch {
      // Ignore already-destroyed client
    }
    if (err) {
      this.payloadRef?.logger.warn({
        event: 'auction.listen_disconnected',
        channel: AUCTION_EVENTS_CHANNEL,
        err,
      })
    }
    if (this.totalSubscribers() > 0) {
      this.scheduleReconnect()
    }
  }

  private async releaseClient(destroy: boolean): Promise<void> {
    const client = this.listenClient
    if (!client) return
    this.listenClient = null
    client.removeListener('notification', this.handleNotificationBound)
    client.removeListener('error', this.handleDisconnectBound)
    client.removeListener('end', this.handleDisconnectBound)
    try {
      if (!destroy) {
        await client.query(`UNLISTEN ${AUCTION_EVENTS_CHANNEL}`).catch(() => {})
      }
      client.release(destroy)
    } catch {
      // Ignore release errors during shutdown
    }
  }

  private handleNotification(msg: PgNotification): void {
    if (msg.channel !== AUCTION_EVENTS_CHANNEL) return
    const event = parseNotification(msg.payload)
    if (!event) return

    if (event.type === 'approval') {
      const buyerSet = this.buyerSubscribers.get(event.buyerId)
      if (!buyerSet?.size) return
      const payload = { type: 'approval', at: Date.now() }
      for (const subscriber of [...buyerSet]) {
        subscriber.send('approval', payload)
      }
      return
    }

    const productSet = this.productSubscribers.get(event.productId)
    if (!productSet?.size) return
    this.pendingProducts.set(event.productId, {
      type: event.type,
      auctionId: event.auctionId,
    })
    void this.flushProduct(event.productId)
  }

  private async flushProduct(productId: number): Promise<void> {
    if (this.inFlightProducts.has(productId)) return
    const next = this.pendingProducts.get(productId)
    if (!next || !this.payloadRef) return
    this.pendingProducts.delete(productId)
    this.inFlightProducts.add(productId)

    try {
      const subscribers = this.productSubscribers.get(productId)
      if (!subscribers?.size) return

      const auction = await latestAuction(this.payloadRef, productId)
      const snapshot = auction
        ? await auctionSnapshot(this.payloadRef, auction, null)
        : undefined
      const data = {
        type: next.type,
        productId,
        auctionId: next.auctionId,
        snapshot,
      }

      for (const subscriber of [...subscribers]) {
        subscriber.send('update', data)
      }
    } catch (error) {
      this.payloadRef?.logger.warn({
        event: 'auction.broadcast_failed',
        productId,
        err: error,
      })
      const subscribers = this.productSubscribers.get(productId)
      if (subscribers?.size) {
        const resync = { at: Date.now() }
        for (const subscriber of [...subscribers]) {
          subscriber.send('resync', resync)
        }
      }
    } finally {
      this.inFlightProducts.delete(productId)
      if (this.pendingProducts.has(productId)) {
        void this.flushProduct(productId)
      }
    }
  }

  private broadcastResync(): void {
    const data = { at: Date.now() }
    for (const set of this.productSubscribers.values()) {
      for (const subscriber of [...set]) {
        subscriber.send('resync', data)
      }
    }
  }

  async shutdown(options?: { clearSubscribers?: boolean }): Promise<void> {
    this.clearIdleRelease()
    this.clearReconnect()
    if (options?.clearSubscribers) {
      this.productSubscribers.clear()
      this.buyerSubscribers.clear()
    }
    this.pendingProducts.clear()
    if (this.connecting !== null) {
      await this.connecting.catch(() => {})
    }
    await this.releaseClient(false)
  }
}

const HUB_SYMBOL = Symbol.for('fazendalermen.auctionEventHub')

export function getAuctionEventHub(): AuctionEventHub {
  const g = globalThis as typeof globalThis & { [HUB_SYMBOL]?: AuctionEventHub }
  if (!g[HUB_SYMBOL]) {
    g[HUB_SYMBOL] = new AuctionEventHub()
  }
  return g[HUB_SYMBOL]
}
