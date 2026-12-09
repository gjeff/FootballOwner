import { describe, expect, it } from 'vitest'
import { SURNAMES } from './names'

describe('names', () => {
  it('has no duplicate surnames', () => {
    const names = SURNAMES.map(([name]) => name)
    expect(new Set(names).size).toBe(names.length)
  })
})
