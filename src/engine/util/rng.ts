// mulberry32: small and fast, and its whole state is one 32-bit number,
// so it can be saved in GameState and resumed exactly.
export interface Rng {
  next(): number                                   // [0, 1)
  int(min: number, max: number): number            // inclusive
  pick<T>(items: readonly T[]): T
  bell(mean: number, sd: number, min?: number, max?: number): number
  /** Unrounded and unclamped normal draw, for fractions like growth rates. */
  normal(mean: number, sd: number): number
  state(): number
  pickWeighted<T>(entries: readonly (readonly [T, number])[]): T
}



export function createRng(initialState: number): Rng {
  let s = initialState >>> 0

  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }

  // Standard normal (Box-Muller)
  const gauss = () => {
    const u = 1 - next() // (0, 1], avoids log(0)
    const v = next()
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
  }

  return {
    next,
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    pick: (items) => {
      const item = items[Math.floor(next() * items.length)]
      if (item === undefined) throw new Error('pick() called on an empty list')
      return item
    },
    // Normal distribution (Box-Muller), rounded and clamped. Default range is 1-100.
    bell: (mean, sd, min = 1, max = 100) => Math.round(Math.min(max, Math.max(min, mean + gauss() * sd))),
    normal: (mean, sd) => mean + gauss() * sd,
    state: () => s,
    pickWeighted: (entries) => {
        const total = entries.reduce((sum, [, weight]) => sum + weight, 0)
        let roll = next() * total
        let last: (typeof entries)[number][0] | undefined
        for (const [item, weight] of entries) {
            last = item
            roll -= weight
            if (roll < 0) return item
        }
        if (last === undefined) throw new Error('pickWeighted() called on an empty list')
        return last // only reachable through floating-point rounding
    },
  }
}
