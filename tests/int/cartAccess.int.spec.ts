import { renderHook, cleanup } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CartAccessProvider, useCartSecret } from '../../src/providers/CartAccess'

const state = vi.hoisted(() => ({ cart: undefined as { id: number; secret?: string } | undefined }))
vi.mock('@payloadcms/plugin-ecommerce/client/react', () => ({ useCart: () => state }))

beforeEach(() => {
  const storage = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: storage.get.bind(storage),
    setItem: storage.set.bind(storage),
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  state.cart = undefined
})

describe('Acesso ao carrinho do visitante', () => {
  it('mantém a chave do carrinho restaurado quando outra aba troca o carrinho', () => {
    localStorage.setItem('cart', '19')
    localStorage.setItem('cart_secret', 'original')
    const { result, rerender } = renderHook(useCartSecret, { wrapper: CartAccessProvider })
    localStorage.setItem('cart', '13')
    localStorage.setItem('cart_secret', 'outra-aba')
    state.cart = { id: 19 }
    rerender()
    expect(result.current(19)).toBe('original')
    expect(result.current(13)).toBeUndefined()
  })

  it('mantém a chave após atualizar itens e a substitui ao criar outro carrinho', () => {
    const { result, rerender } = renderHook(useCartSecret, { wrapper: CartAccessProvider })
    state.cart = { id: 1, secret: 'primeira' }
    rerender()
    state.cart = { id: 1 }
    rerender()
    expect(result.current(1)).toBe('primeira')
    state.cart = { id: 2, secret: 'segunda' }
    rerender()
    expect(result.current(1)).toBeUndefined()
    expect(result.current(2)).toBe('segunda')
  })
})
