import type { Payload, PayloadRequest } from 'payload'

type QueryResultRow = Record<string, unknown>

type PgPoolLike = {
  query: (
    text: string,
    values?: unknown[],
  ) => Promise<{ rowCount?: number | null; rows: QueryResultRow[] }>
}

function getPool(payload: Payload): PgPoolLike | null {
  const db = payload?.db as { pool?: PgPoolLike } | undefined
  if (!db?.pool || typeof db.pool.query !== 'function') {
    return null
  }
  return db.pool
}

export type ReservableOrderItem = {
  productId: number | string
  variantId?: number | string | null
  quantity: number
  herdGroupId?: number | string | null
  headCount?: number | null
}

type AppliedDeduction =
  | { kind: 'herd'; herdGroupId: number | string; heads: number; productId: number | string }
  | { kind: 'variant'; variantId: number | string; quantity: number }
  | { kind: 'product'; productId: number | string; quantity: number; markedReserved: boolean }

export type ReserveResult = { ok: true; deducted: boolean } | { ok: false; reason: 'out_of_stock' }

async function rollbackDeductions(pool: PgPoolLike, applied: AppliedDeduction[]): Promise<void> {
  for (let i = applied.length - 1; i >= 0; i -= 1) {
    const entry = applied[i]
    if (!entry) continue
    if (entry.kind === 'herd') {
      await pool.query('UPDATE herd_groups SET total_heads = total_heads + $1 WHERE id = $2', [
        entry.heads,
        entry.herdGroupId,
      ])
    } else if (entry.kind === 'variant') {
      await pool.query(
        'UPDATE variants SET inventory = COALESCE(inventory, 0) + $1 WHERE id = $2',
        [entry.quantity, entry.variantId],
      )
    } else {
      await pool.query(
        entry.markedReserved
          ? "UPDATE products SET inventory = COALESCE(inventory, 0) + $1, availability = 'available' WHERE id = $2"
          : 'UPDATE products SET inventory = COALESCE(inventory, 0) + $1 WHERE id = $2',
        [entry.quantity, entry.productId],
      )
      await pool.query(
        entry.markedReserved
          ? "UPDATE _products_v SET version_inventory = COALESCE(version_inventory, 0) + $1, version_availability = 'available'::enum__products_v_version_availability WHERE parent_id = $2 AND latest = true"
          : 'UPDATE _products_v SET version_inventory = COALESCE(version_inventory, 0) + $1 WHERE parent_id = $2 AND latest = true',
        [entry.quantity, entry.productId],
      )
    }
  }
}

export async function reserveOrderItems(
  payload: Payload,
  _req: PayloadRequest | undefined,
  items: ReservableOrderItem[],
): Promise<ReserveResult> {
  const pool = getPool(payload)
  if (!pool || items.length === 0) {
    return { ok: true, deducted: false }
  }

  const applied: AppliedDeduction[] = []

  try {
    for (const item of items) {
      const qty = Math.max(0, Math.floor(item.quantity))
      if (qty === 0) continue

      if (item.herdGroupId !== null && item.herdGroupId !== undefined) {
        const headsPerUnit = Math.max(1, Math.floor(item.headCount ?? 1))
        const heads = qty * headsPerUnit

        const herdRes = await pool.query(
          'UPDATE herd_groups SET total_heads = total_heads - $1 WHERE id = $2 AND total_heads >= $1 RETURNING total_heads',
          [heads, item.herdGroupId],
        )

        if (!herdRes.rowCount || herdRes.rowCount < 1) {
          await rollbackDeductions(pool, applied)
          return { ok: false, reason: 'out_of_stock' }
        }

        applied.push({
          kind: 'herd',
          herdGroupId: item.herdGroupId,
          heads,
          productId: item.productId,
        })
      } else if (item.variantId !== null && item.variantId !== undefined) {
        const variantRes = await pool.query(
          'UPDATE variants SET inventory = inventory - $1 WHERE id = $2 AND COALESCE(inventory, 0) >= $1 RETURNING inventory',
          [qty, item.variantId],
        )

        if (!variantRes.rowCount || variantRes.rowCount < 1) {
          await rollbackDeductions(pool, applied)
          return { ok: false, reason: 'out_of_stock' }
        }

        applied.push({
          kind: 'variant',
          variantId: item.variantId,
          quantity: qty,
        })
      } else {
        const productRes = await pool.query(
          `UPDATE products
           SET inventory = inventory - $1,
               availability = CASE WHEN inventory - $1 = 0 THEN 'reserved' ELSE availability END
           WHERE id = $2
             AND COALESCE(inventory, 0) >= $1
             AND COALESCE(availability, 'available') = 'available'
             AND COALESCE(auction_only, false) = false
           RETURNING inventory, availability`,
          [qty, item.productId],
        )

        if (!productRes.rowCount || productRes.rowCount < 1) {
          await rollbackDeductions(pool, applied)
          return { ok: false, reason: 'out_of_stock' }
        }

        const remaining = Number(productRes.rows[0]?.inventory ?? 0)
        const nextAvailability = productRes.rows[0]?.availability
        await pool.query(
          `UPDATE _products_v
           SET version_inventory = $1,
               version_availability = $2::enum__products_v_version_availability
           WHERE parent_id = $3 AND latest = true`,
          [remaining, nextAvailability ?? 'available', item.productId],
        )
        applied.push({
          kind: 'product',
          productId: item.productId,
          quantity: qty,
          markedReserved: remaining === 0,
        })
      }
    }

    return { ok: true, deducted: applied.length > 0 }
  } catch (error) {
    await rollbackDeductions(pool, applied).catch(() => undefined)
    throw error
  }
}

export type OrderItemRef = {
  product?:
    | number
    | string
    | {
        id: number | string
        herdGroup?: number | string | { id: number | string } | null
        headCount?: number | null
      }
    | null
  variant?: number | string | { id: number | string; headCount?: number | null } | null
  quantity?: number | null
}

async function resolveOrderItemRefs(
  payload: Payload,
  items: OrderItemRef[],
): Promise<ReservableOrderItem[]> {
  const resolved: ReservableOrderItem[] = []

  for (const item of items) {
    const qty = Math.max(0, Math.floor(item.quantity ?? 0))
    if (!item.product || qty === 0) continue

    const productId = typeof item.product === 'object' ? item.product.id : item.product
    const variantId =
      item.variant !== null && item.variant !== undefined
        ? typeof item.variant === 'object'
          ? item.variant.id
          : item.variant
        : null

    let herdGroupId: number | string | null = null
    let headCount = 1

    if (typeof item.product === 'object') {
      const rawHerd = item.product.herdGroup
      herdGroupId = rawHerd ? (typeof rawHerd === 'object' ? rawHerd.id : rawHerd) : null
      headCount = item.product.headCount ?? 1
    } else {
      const prodDoc = await payload.findByID({
        collection: 'products',
        id: productId,
        depth: 0,
        overrideAccess: true,
        disableErrors: true,
      })
      if (prodDoc) {
        const rawHerd = (
          prodDoc as { herdGroup?: number | string | { id: number | string } | null }
        ).herdGroup
        herdGroupId = rawHerd ? (typeof rawHerd === 'object' ? rawHerd.id : rawHerd) : null
        headCount = (prodDoc as { headCount?: number | null }).headCount ?? 1
      }
    }

    if (variantId !== null) {
      if (
        item.variant &&
        typeof item.variant === 'object' &&
        typeof item.variant.headCount === 'number'
      ) {
        headCount = item.variant.headCount
      } else {
        const varDoc = await payload.findByID({
          collection: 'variants',
          id: variantId,
          depth: 0,
          overrideAccess: true,
          disableErrors: true,
        })
        if (varDoc && typeof (varDoc as { headCount?: number | null }).headCount === 'number') {
          headCount = (varDoc as { headCount?: number | null }).headCount ?? headCount
        }
      }
    }

    resolved.push({
      productId,
      variantId,
      quantity: qty,
      herdGroupId,
      headCount,
    })
  }

  return resolved
}

export async function restoreOrderItems(
  payload: Payload,
  _req: PayloadRequest | undefined,
  items: OrderItemRef[],
): Promise<void> {
  const pool = getPool(payload)
  if (!pool || items.length === 0) return

  const resolved = await resolveOrderItemRefs(payload, items)

  for (const item of resolved) {
    if (item.herdGroupId !== null && item.herdGroupId !== undefined) {
      const heads = item.quantity * Math.max(1, Math.floor(item.headCount ?? 1))
      await pool.query('UPDATE herd_groups SET total_heads = total_heads + $1 WHERE id = $2', [
        heads,
        item.herdGroupId,
      ])
    } else if (item.variantId !== null && item.variantId !== undefined) {
      await pool.query(
        'UPDATE variants SET inventory = COALESCE(inventory, 0) + $1 WHERE id = $2',
        [item.quantity, item.variantId],
      )
    } else {
      await pool.query(
        `UPDATE products
         SET inventory = COALESCE(inventory, 0) + $1,
             availability = CASE WHEN availability = 'reserved' THEN 'available' ELSE availability END
         WHERE id = $2`,
        [item.quantity, item.productId],
      )
      await pool.query(
        `UPDATE _products_v
         SET version_inventory = COALESCE(version_inventory, 0) + $1,
             version_availability = CASE WHEN version_availability = 'reserved'::enum__products_v_version_availability THEN 'available'::enum__products_v_version_availability ELSE version_availability END
         WHERE parent_id = $2 AND latest = true`,
        [item.quantity, item.productId],
      )
    }
  }
}

export async function markOrderItemsSold(
  payload: Payload,
  _req: PayloadRequest | undefined,
  items: OrderItemRef[],
): Promise<void> {
  const pool = getPool(payload)
  if (!pool || items.length === 0) return

  const resolved = await resolveOrderItemRefs(payload, items)
  const nowIso = new Date().toISOString()

  for (const item of resolved) {
    if (item.herdGroupId !== null && item.herdGroupId !== undefined) {
      const soldHerdRes = await pool.query(
        `UPDATE products p
         SET availability = 'sold',
             sold_at = COALESCE(sold_at, $1)
         FROM herd_groups h
         WHERE p.id = $2
           AND p.herd_group_id = h.id
           AND h.total_heads = 0
         RETURNING p.sold_at`,
        [nowIso, item.productId],
      )
      if (soldHerdRes.rowCount && soldHerdRes.rowCount > 0) {
        await pool.query(
          `UPDATE _products_v
           SET version_availability = 'sold'::enum__products_v_version_availability,
               version_sold_at = COALESCE(version_sold_at, $1)
           WHERE parent_id = $2 AND latest = true`,
          [nowIso, item.productId],
        )
      }
    } else if (item.variantId === null || item.variantId === undefined) {
      const soldProductRes = await pool.query(
        `UPDATE products
         SET availability = 'sold',
             sold_at = COALESCE(sold_at, $1)
         WHERE id = $2
           AND COALESCE(inventory, 0) = 0
         RETURNING sold_at`,
        [nowIso, item.productId],
      )
      if (soldProductRes.rowCount && soldProductRes.rowCount > 0) {
        await pool.query(
          `UPDATE _products_v
           SET version_availability = 'sold'::enum__products_v_version_availability,
               version_sold_at = COALESCE(version_sold_at, $1)
           WHERE parent_id = $2 AND latest = true`,
          [nowIso, item.productId],
        )
      }
    }
  }
}
