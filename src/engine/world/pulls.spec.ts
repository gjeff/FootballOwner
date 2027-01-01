import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import { PULLS } from '@/data/popularityPulls'
import { ENJOYMENT_PARTS, type EnjoymentPart } from '@/types/world'
import type { GameState } from '@/types/game'
import { buildOptions } from '../league/difficulty'
import { createNewGame } from '../league/newGame'
import { finishYear, SUPPORTED } from '../testSupport'
import { rememberEnjoyment } from './enjoyment'
import { footballPulls, franchisePulls, leaguePulls, sizeOf } from './pulls'

const played = (() => {
  let s = createNewGame({ startYear: 1933, cityId: 'canton-oh', teamLocationName: 'Canton', leagueName: 'The League', teamCount: 8, options: { ...buildOptions('normal', getEra(1933)), events: 'real' } }, 7)
  for (let i = 0; i < 3; i++) s = finishYear(s, SUPPORTED)
  return s
})()
const me = played.userFranchiseId
/** The same league where our team's last seasons all went this way. */
const record = (wins: number, losses: number): GameState => ({
  ...played,
  franchises: played.franchises.map((f) => (f.id === me ? { ...f, seasons: f.seasons.map((r) => ({ ...r, wins, losses, ties: 0, champion: false })) } : f)),
  season: null,
}) as GameState
const spending = (marketing: number): GameState => ({ ...played, finances: { ...played.finances, [me]: { ...played.finances[me]!, policies: { ...played.finances[me]!.policies, marketing } } } })
const said = (items: { text: string }[]) => items.map((p) => p.text).join(' | ')

describe('what helps and hurts popularity', () => {
  it('says winning helps and losing hurts', () => {
    expect(said(franchisePulls(record(10, 2), me).good)).toContain('A winning team year after year')
    expect(said(franchisePulls(record(2, 10), me).bad)).toContain('Years of losing')
  })

  it('says whether marketing is high or low', () => {
    expect(said(franchisePulls(spending(0), me).bad)).toContain('You spend little on marketing')
    expect(said(franchisePulls(spending(100), me).good)).toContain('You spend more than most on marketing')
  })

  it('puts the biggest first, a few a side, on the side it belongs', () => {
    for (const p of [...played.franchises.map((f) => franchisePulls(played, f.id)), leaguePulls(played), footballPulls(played)]) {
      for (const [side, sign] of [[p.good, 1], [p.bad, -1]] as const) {
        expect(side.length).toBeLessThanOrEqual(PULLS.most)
        const sizes = side.map((x) => x.effect * sign)
        expect(sizes.every((n) => n >= PULLS.least)).toBe(true)
        expect(sizes).toEqual([...sizes].sort((a, b) => b - a))
        expect(side.every((x) => x.text.length > 0)).toBe(true)
      }
    }
    expect(sizeOf({ text: '', effect: -PULLS.big })).toBe('Big')
  })

  it('names what people do not enjoy about the games', () => {
    const none = Object.fromEntries(ENJOYMENT_PARTS.map((p) => [p, 0])) as Record<EnjoymentPart, number>
    const why = { expected: none, weeks: 20, season: { year: played.clock.leagueYear, weeks: 10, enjoyment: -10, parts: { ...none, length: -12 } } }
    const dull = { ...played, world: { ...played.world, enjoymentWhy: why } } as GameState
    expect(said(leaguePulls(dull).bad)).toContain('games take too long')
    expect(said(footballPulls(dull).bad)).toContain('games take too long')
  })

  it('adds up the season week by week and starts over with a new one', () => {
    const parts = Object.fromEntries(ENJOYMENT_PARTS.map((p) => [p, p === 'length' ? -1 : 0])) as Record<EnjoymentPart, number>
    let w = rememberEnjoyment(undefined, 1950, 0, parts, 12)
    w = rememberEnjoyment(w, 1950, -1, { ...parts, length: -3 }, 12)
    expect(w.season.weeks).toBe(2)
    expect(w.season.enjoyment).toBe(-1)
    expect(rememberEnjoyment(w, 1951, 1, parts, 12).season.weeks).toBe(1)
  })

  it('leaves the league as it was, and copes with a league that has never played', () => {
    const before = JSON.stringify(played)
    leaguePulls(played)
    franchisePulls(played, me)
    expect(JSON.stringify(played)).toBe(before)
    const fresh = createNewGame({ startYear: 1890, cityId: 'canton-oh', teamLocationName: 'Canton', leagueName: 'L', teamCount: 6, options: { ...buildOptions('normal', getEra(1890)), events: 'real' } }, 3)
    expect(franchisePulls(fresh, fresh.userFranchiseId).good).toBeDefined()
    expect(leaguePulls(fresh).good).toBeDefined()
  })
})
