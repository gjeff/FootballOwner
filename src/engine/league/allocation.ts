/** Round non-negative floats to integers that sum exactly to `total` (largest remainder). */
export function roundToTotal(raw: number[], total: number): number[] {
  const out = raw.map((v) => Math.floor(v))
  let leftover = total - out.reduce((a, b) => a + b, 0)
  const byFraction = raw
    .map((v, i) => ({ i, frac: v - Math.floor(v) }))
    .sort((a, b) => b.frac - a.frac)
  for (const { i } of byFraction) {
    if (leftover <= 0) break
    out[i] = (out[i] ?? 0) + 1
    leftover--
  }
  return out
}

/** Scale weights to integer points summing to `total`, giving every slot at least `min`. */
export function normalizeAllocation(weights: number[], total = 100, min = 0): number[] {
  const pool = total - min * weights.length
  const sum = weights.reduce((a, b) => a + b, 0)
  const raw = weights.map((w) => (sum > 0 ? (pool * w) / sum : pool / weights.length))
  return roundToTotal(raw, pool).map((points) => points + min)
}

/**
 * Set `changedId` to `requested` and rescale the others in proportion to their points
 * above `min`, so the group still sums to `total`. `min` should be an integer.
 */
export function rebalanceAllocation(
  current: Record<string, number>,
  ids: string[],
  changedId: string,
  requested: number,
  total = 100,
  min = 0,
): Record<string, number> {
  const others = ids.filter((id) => id !== changedId)
  if (others.length === 0) return { [changedId]: total }

  const changed = Math.round(Math.min(Math.max(requested, min), total - min * others.length))
  const pool = total - changed - min * others.length

  const weights = others.map((id) => Math.max((current[id] ?? 0) - min, 0))
  const weightSum = weights.reduce((a, b) => a + b, 0)
  const raw = weights.map((w) => (weightSum > 0 ? (pool * w) / weightSum : pool / others.length))
  const rounded = roundToTotal(raw, pool)

  const result: Record<string, number> = { [changedId]: changed }
  others.forEach((id, k) => {
    result[id] = min + (rounded[k] ?? 0)
  })
  return result
}
