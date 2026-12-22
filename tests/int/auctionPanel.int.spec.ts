import { act, cleanup, render, screen } from '@testing-library/react'
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuctionPanel } from '@/components/product/AuctionPanel'
import type { AuctionSnapshot } from '@/lib/auctions/service'

const BASE_NOW = Date.parse('2026-12-22T22:00:00.000Z')

function makeSnapshot(overrides: Partial<AuctionSnapshot> = {}): AuctionSnapshot {
  return {
    id: 1,
    phase: 'open',
    now: BASE_NOW,
    startsAt: new Date(BASE_NOW - 60_000).toISOString(),
    endsAt: new Date(BASE_NOW + 15 * 60_000).toISOString(),
    openingBid: 100_000,
    increment: 5_000,
    amount: null,
    minimum: 100_000,
    bidCount: 0,
    recentBids: [],
    approval: 'guest',
    leading: false,
    ownBid: false,
    cancelReason: null,
    orderCancelled: false,
    order: null,
    ...overrides,
  }
}

function jsonResponse(snapshot: AuctionSnapshot) {
  return new Response(JSON.stringify(snapshot), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

async function flushMicrotasks() {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
  })
}

describe('AuctionPanel polling', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(BASE_NOW)
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    })
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('polls an open auction every 5s even when server now advances', async () => {
    let call = 0
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      call += 1
      return jsonResponse(makeSnapshot({ now: BASE_NOW + call * 123 }))
    })

    render(
      React.createElement(AuctionPanel, {
        product: 1,
        slug: 'lote-aberto',
        initialSnapshot: makeSnapshot(),
      }),
    )

    await flushMicrotasks()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('timer').textContent).toBe('15 minutos')

    await act(async () => {
      vi.advanceTimersByTime(4_999)
    })
    await flushMicrotasks()
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await act(async () => {
      vi.advanceTimersByTime(1)
    })
    await flushMicrotasks()
    expect(fetchMock).toHaveBeenCalledTimes(2)

    await act(async () => {
      vi.advanceTimersByTime(5_000)
    })
    await flushMicrotasks()
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('polls an upcoming auction (>10 min until start) every 60s', async () => {
    const startsAt = new Date(BASE_NOW + 30 * 60_000).toISOString()
    const endsAt = new Date(BASE_NOW + 60 * 60_000).toISOString()
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () =>
        jsonResponse(makeSnapshot({ phase: 'upcoming', startsAt, endsAt, now: Date.now() })),
      )

    render(
      React.createElement(AuctionPanel, {
        product: 2,
        slug: 'lote-agendado',
        initialSnapshot: makeSnapshot({ phase: 'upcoming', startsAt, endsAt }),
      }),
    )

    await flushMicrotasks()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('timer').textContent).toBe('30 minutos')

    await act(async () => {
      vi.advanceTimersByTime(59_999)
    })
    await flushMicrotasks()
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await act(async () => {
      vi.advanceTimersByTime(1)
    })
    await flushMicrotasks()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('fetches a terminal auction once and stops polling', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () =>
        jsonResponse(makeSnapshot({ phase: 'sold', now: Date.now() })),
      )

    render(
      React.createElement(AuctionPanel, {
        product: 3,
        slug: 'lote-encerrado',
        initialSnapshot: makeSnapshot({ phase: 'sold' }),
      }),
    )

    await flushMicrotasks()
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await act(async () => {
      vi.advanceTimersByTime(60_000)
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await flushMicrotasks()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('respects Retry-After on 429 and clears the error on recovery', async () => {
    let call = 0
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      call += 1
      if (call === 1) {
        return new Response(JSON.stringify({ error: 'Muitas consultas.' }), {
          status: 429,
          headers: { 'Content-Type': 'application/json', 'Retry-After': '12' },
        })
      }
      return jsonResponse(makeSnapshot({ now: Date.now() }))
    })

    render(
      React.createElement(AuctionPanel, {
        product: 4,
        slug: 'lote-429',
        initialSnapshot: makeSnapshot(),
      }),
    )

    await flushMicrotasks()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('alert').textContent).toContain(
      'Não foi possível atualizar o leilão. Tente novamente em instantes.',
    )

    await act(async () => {
      vi.advanceTimersByTime(11_999)
    })
    await flushMicrotasks()
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await act(async () => {
      vi.advanceTimersByTime(1)
    })
    await flushMicrotasks()
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

class MockEventSource {
  static instances: MockEventSource[] = []
  url: string
  closed = false
  private listeners = new Map<string, Set<(event: Event) => void>>()

  constructor(url: string) {
    this.url = url
    MockEventSource.instances.push(this)
  }

  addEventListener(type: string, listener: (event: Event) => void) {
    let set = this.listeners.get(type)
    if (!set) {
      set = new Set()
      this.listeners.set(type, set)
    }
    set.add(listener)
  }

  removeEventListener(type: string, listener: (event: Event) => void) {
    this.listeners.get(type)?.delete(listener)
  }

  emit(type: string, data?: unknown) {
    if (this.closed) return
    const event =
      data === undefined
        ? new Event(type)
        : (new MessageEvent(type, { data: JSON.stringify(data) }) as Event)
    for (const listener of this.listeners.get(type) ?? []) {
      listener(event)
    }
  }

  close() {
    this.closed = true
  }
}

describe('AuctionPanel SSE', () => {
  const originalEventSource = globalThis.EventSource

  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(BASE_NOW)
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    })
    MockEventSource.instances = []
    ;(globalThis as unknown as { EventSource: typeof MockEventSource }).EventSource =
      MockEventSource
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    vi.restoreAllMocks()
    if (originalEventSource) {
      globalThis.EventSource = originalEventSource
    } else {
      delete (globalThis as unknown as { EventSource?: unknown }).EventSource
    }
  })

  it('uses 60s safety-net polling while SSE is connected and applies guest updates without refetch', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () => jsonResponse(makeSnapshot({ now: Date.now() })))

    render(
      React.createElement(AuctionPanel, {
        product: 10,
        slug: 'lote-sse',
        initialSnapshot: makeSnapshot(),
      }),
    )

    await flushMicrotasks()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(MockEventSource.instances).toHaveLength(1)
    const source = MockEventSource.instances[0]
    expect(source.url).toBe('/api/auction-stream/10')

    await act(async () => {
      source.emit('open')
    })
    await act(async () => {
      vi.advanceTimersByTime(10_000)
    })
    await flushMicrotasks()
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await act(async () => {
      source.emit('update', {
        type: 'bid',
        snapshot: makeSnapshot({
          now: BASE_NOW + 10_500,
          amount: 120_000,
          minimum: 125_000,
          bidCount: 2,
        }),
      })
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(screen.getByText(/R\$\s*1\.200,00/)).toBeTruthy()
    expect(screen.getByText(/2 lances/)).toBeTruthy()

    await act(async () => {
      vi.advanceTimersByTime(60_000)
    })
    await flushMicrotasks()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('refetches personalized snapshot on update for approved bidder and on approval event', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () =>
        jsonResponse(makeSnapshot({ approval: 'approved', ownBid: true, leading: true })),
      )

    render(
      React.createElement(AuctionPanel, {
        product: 11,
        slug: 'lote-sse-approved',
        initialSnapshot: makeSnapshot({ approval: 'approved', ownBid: true, leading: true }),
      }),
    )

    await flushMicrotasks()
    const source = MockEventSource.instances[0]
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await act(async () => {
      source.emit('open')
      source.emit('update', { type: 'bid', snapshot: makeSnapshot({ amount: 150_000 }) })
    })
    await flushMicrotasks()
    expect(fetchMock).toHaveBeenCalledTimes(2)

    await act(async () => {
      source.emit('approval', { type: 'approval', at: Date.now() })
    })
    await flushMicrotasks()
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('closes EventSource on terminal update and falls back to 5s polling on SSE error', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () => jsonResponse(makeSnapshot({ now: Date.now() })))

    render(
      React.createElement(AuctionPanel, {
        product: 12,
        slug: 'lote-sse-fallback',
        initialSnapshot: makeSnapshot(),
      }),
    )

    await flushMicrotasks()
    const source = MockEventSource.instances[0]
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await act(async () => {
      source.emit('open')
      source.emit('error')
    })
    await act(async () => {
      vi.advanceTimersByTime(5_000)
    })
    await flushMicrotasks()
    expect(fetchMock).toHaveBeenCalledTimes(2)

    // Reconnect triggers a catch-up fetch
    await act(async () => {
      source.emit('open')
    })
    await flushMicrotasks()
    expect(fetchMock).toHaveBeenCalledTimes(3)

    // Terminal update closes stream and stops polling
    await act(async () => {
      source.emit('update', {
        type: 'settled',
        snapshot: makeSnapshot({ phase: 'sold', now: BASE_NOW + 6_000 }),
      })
    })
    expect(source.closed).toBe(true)

    await act(async () => {
      vi.advanceTimersByTime(60_000)
    })
    await flushMicrotasks()
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })
})
