import { describe, expect, it } from 'vitest'
import { STADIUM_VALUE } from '@/data/stadium'
import { getEra } from '@/data/eras'
import { buildOptions } from '../league/difficulty'
import { createNewGame } from '../league/newGame'
import { assetValue, operatingValue } from '../finance/valuation'
import { estimateTickets } from '../finance/estimators'
import { applyProject, newVenueOptions, quoteProject } from './stadium'
import { age, bookOf, finalValue, invest, newBook } from './value'

const s = createNewGame({ startYear: 1966, cityId: getEra(1966).takeover!.slots[0]!, teamLocationName: 'Home', leagueName: 'L', teamCount: 24, options: buildOptions('normal', getEra(1966)) }, 5)
const year = s.clock.leagueYear

describe('stadium value', () => {
  it('opens at 80% of its cost and runs in a straight line to 10%', () => {
    let b = newBook(s, year, 10_000_000)
    expect(b.value).toBe(8_000_000)
    const drops: number[] = []
    for (let i = 0; i < STADIUM_VALUE.life; i++) { const n = age(s, year, b); drops.push(b.value - n.value); b = n }
    expect(b.left).toBe(0)
    expect(b.value).toBe(1_000_000)
    expect(Math.max(...drops) - Math.min(...drops)).toBeLessThan(10)
    expect(age(s, year, b).value).toBe(1_000_000)
  })
  it('lasts longer when kept up, and less long when let go', () => {
    const run = (trend: number) => { let b = newBook(s, year, 10_000_000); let n = 0; while (b.left > 0) { b = age(s, year, b, trend); n++ } return n }
    expect(run(6)).toBe(100)
    expect(run(-5)).toBeLessThan(40)
  })
  it('a renovation adds value and years, never past a new building\'s life', () => {
    let b = newBook(s, year, 10_000_000)
    for (let i = 0; i < 40; i++) b = age(s, year, b)
    const n = invest(s, year, b, 3_000_000, 15)
    expect(n.value).toBe(b.value + 2_400_000)
    expect(n.left).toBe(25)
    expect(invest(s, year, n, 1, 60).left).toBe(STADIUM_VALUE.life)
  })
  it('works out an older stadium from its age', () => {
    const st = { ...s.finances[s.franchises[0]!.id]!.stadium, ownership: 'owned' as const, book: undefined }
    const [fresh, mid, old] = [year, year - 25, year - 80].map((yearBuilt) => bookOf(s, { ...st, yearBuilt }, year))
    expect(fresh!.left).toBe(50)
    expect(mid!.left).toBe(25)
    expect(old!.left).toBe(0)
    expect(old!.value).toBe(finalValue(s, year, old!))
  })
  it('a new stadium counts toward the franchise, on top of the business', () => {
    const open = { ...s, clock: { ...s.clock, phase: 'StartOfLeagueYear' as const } }
    const id = s.userFranchiseId
    const fin = open.finances[id]!
    const team = open.franchises.find((f) => f.id === id)!
    const option = newVenueOptions(open, team, estimateTickets(open, id, fin, 50).demand)[0]!
    const after = applyProject(open, id, { kind: 'replace', option })
    const st = after.finances[id]!.stadium
    expect(assetValue(after, st)).toBe(Math.round(option.cost * 0.8))
    const earned = [{ profit: 1_000_000 }]
    expect(operatingValue(after, st, earned) - operatingValue(after, { ...st, ownership: 'rented', annualRent: 1 }, earned)).toBe(Math.round(option.cost * 0.8))
    const more = quoteProject(after, id, { kind: 'renovate', level: 'major' })
    expect(more.stadium.book!.value).toBe(st.book!.value + Math.round(more.cost * 0.8))
  })
})
