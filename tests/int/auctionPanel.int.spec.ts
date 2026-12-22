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
