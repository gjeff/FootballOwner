import { describe, expect, it } from 'vitest'
import { INJURIES } from '@/data/injuries'
import type { Position } from '@/types/people'
import { injuryPhrase } from './injuries'

describe('injury phrases', () => {
  it('always has several for any year, length and position', () => {
    for (const year of [1890, 1920, 1945, 1966, 1983, 2026, 2080]) for (const days of [2, 10, 45, 200]) for (const at of ['QB', 'OL', 'K'] as Position[]) {
      const seen = new Set(Array.from({ length: 60 }, (_, i) => injuryPhrase(`p${i}`, `${year}-10-05`, days, at)))
      expect(seen.size, `${year} ${days} ${at}`).toBeGreaterThan(6)
    }
  })
  it('reads the same every time, and fits how long he is out', () => {
    expect(injuryPhrase('p1', '1966-10-05', 200, 'QB')).toBe(injuryPhrase('p1', '1966-10-05', 200, 'QB'))
    const texts = (i: number) => INJURIES[i]!.what.map((x) => (typeof x === 'string' ? x : x.text))
    expect(texts(3)).toContain(injuryPhrase('p9', '1966-10-05', 120, 'OL'))
    expect(texts(0)).toContain(injuryPhrase('p9', '1966-10-05', 0, 'OL'))
  })
  it('never blames a phone in 1966', () => {
    for (let i = 0; i < 300; i++) expect(injuryPhrase(`p${i}`, '1966-10-05', 3, 'WR')).not.toMatch(/phone|video|contact lens case/)
  })
})
