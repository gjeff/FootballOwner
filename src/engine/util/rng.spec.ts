import { describe, expect, it } from 'vitest'
import { createRng } from './rng'

describe('rng', () => {
  it('is deterministic for a seed', () => {
    const a = createRng(42)
    const b = createRng(42)
    for (let i = 0; i < 100; i++) expect(a.next()).toBe(b.next())
  })

  it('resumes exactly from a saved state', () => {
    const a = createRng(7)
    for (let i = 0; i < 25; i++) a.next()
    const resumed = createRng(a.state())
    for (let i = 0; i < 100; i++) expect(resumed.next()).toBe(a.next())
  })

  it('keeps int() inside its inclusive bounds', () => {
    const r = createRng(1)
    for (let i = 0; i < 1000; i++) {
      const n = r.int(3, 5)
      expect(n).toBeGreaterThanOrEqual(3)
      expect(n).toBeLessThanOrEqual(5)
    }
  })
})
