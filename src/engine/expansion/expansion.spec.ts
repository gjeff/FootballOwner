import { beforeAll, describe, expect, it } from 'vitest'
import type { GameState } from '@/types/game'
import { getEra } from '@/data/eras'
import { buildOptions } from '@/engine/league/difficulty'
import { prepareExistingLeague, claimFranchise } from '@/engine/league/existingLeague'
import { advance, closeDecision } from '@/engine/phases/advance'
import { coversYear } from '@/engine/acquisition/contracts'
import { draftOrder } from '@/engine/acquisition/draft'
import { picksOf, roundPicks, slotAt } from '@/engine/acquisition/picks'
import { gmOf, headCoachOf } from '@/engine/staff/staff'
import { milesBetween } from '@/engine/relocation/outlook'
import { cityCase, expansionBlocked, suggestedHomes, usualClubs, usualPlan, usualProtection, withPlanned } from './plan'
import { expandLeague } from './found'
import { considerBids } from './bids'
import { exposed, protectPlayers, suggestedList } from './protect'

// Expansion (Jeff, Dec 31), on a 1983 league: contracts, a Draft, 28 clubs.

let before: GameState
let after: GameState
const cities: string[] = []

const next = (start: GameState) => {
  let s = start
  for (const d of s.decisions) s = closeDecision(s, d.id)
  return advance(s, { kind: 'endOfPhase' }).state
}

beforeAll(() => {
  const p = prepareExistingLeague({ startYear: 1983, teamLocationName: 'X', leagueName: 'L', teamCount: 28, options: buildOptions('normal', getEra(1983)) }, 11)
  before = claimFranchise(p.state, p.state.franchises[3]!.id)
  for (let i = 0; i < 2; i++) cities.push(suggestedHomes(withPlanned(before, cities))[0]!.there.cityId)
  after = expandLeague(before, { ...usualPlan(before, 2), draft: true, extraPicks: true, cityIds: cities })
}, 300_000)

describe('expansion', () => {
  it('suggests two clubs in cities with room, never next to anyone', () => {
    expect(usualClubs(before)).toBe(2)
    expect(usualProtection(before, 2)).toBe(17)
    expect(usualProtection(before, 6)).toBeLessThan(17)
    for (const f of before.franchises) for (const c of cities) expect(milesBetween(f.cityId, c)).toBeGreaterThan(60)
    expect(milesBetween(cities[0]!, cities[1]!)).toBeGreaterThan(60)
    expect(cityCase(before, 'aberdeen-sd').grade).toBe('never')
    // The second city is judged with the first club in it.
    expect(cityCase(withPlanned(before, [cities[0]!]), cities[0]!).there.tooClose).toBe(true)
  })

  it('hears from investors only long after the league should have grown (Jeff, Dec 31)', () => {
    const year = before.clock.leagueYear
    const quiet: GameState = { ...before, decisions: [], events: { ...before.events, suggestionCooldowns: {} }, finances: Object.fromEntries(Object.entries(before.finances).map(([id, f]) => [id, { ...f, history: [{ ...f.history.at(-1)!, profit: 1 }] }])) }
    const bids = (s: GameState) => considerBids(s).decisions.filter((d) => d.kind === 'expansionBid')
    // The first year only starts the wait.
    const noted = considerBids(quiet)
    expect(bids(quiet)).toHaveLength(0)
    expect(noted.league.readyCities?.[cities[0]!]).toBe(year)
    const since = (years: number): GameState => ({ ...quiet, league: { ...quiet.league, readyCities: { [cities[0]!]: year - years } } })
    expect(bids(since(11))).toHaveLength(0)
    expect(bids(since(12))[0]).toMatchObject({ mandatory: false, refs: { cityId: cities[0] } })
    // Not again for years once asked, nor soon after clubs have joined.
    const asked = considerBids(since(12))
    expect(bids({ ...asked, decisions: [] })).toHaveLength(0)
    expect(bids({ ...since(12), franchises: quiet.franchises.map((f, i) => (i ? f : { ...f, joined: { year: year - 8, fee: 0, assistance: 0, stayUntil: year } })) })).toHaveLength(0)
  })

  it('founds whole clubs: staff, a stadium, money and a place in the league', () => {
    expect(after.franchises).toHaveLength(30)
    const fresh = after.franchises.filter((f) => f.joined)
    expect(fresh.map((f) => f.cityId)).toEqual(cities)
    for (const f of fresh) {
      expect(gmOf(after, f.id)).toBeTruthy()
      expect(headCoachOf(after, f.id)).toBeTruthy()
      expect(after.finances[f.id]!.cash).toBeGreaterThan(0)
      expect(after.finances[f.id]!.stadium.capacity).toBeGreaterThan(10_000)
      expect(after.league.alignment.conferences.flatMap((c) => c.divisions.flatMap((d) => d.teamIds))).toContain(f.id)
    }
    expect(new Set(after.franchises.map((f) => f.abbreviation)).size).toBe(30)
    const fees = fresh.reduce((t, f) => t + f.joined!.fee, 0)
    expect(fees).toBeGreaterThan(0)
    expect(after.leagueFinances!.actual.revenue.expansionFees).toBe(fees)
    expect(Object.values(after.leagueFinances!.shares).reduce((a, b) => a + b, 0)).toBeCloseTo(1)
    expect(expansionBlocked(after)).toMatch(/find their feet/)
    // Nobody else lost staff he can't replace.
    for (const f of after.franchises) if (f.id !== after.userFranchiseId) expect(headCoachOf(after, f.id)).toBeTruthy()
  })

  it('asks the owner for his list, and never takes a player on it', () => {
    const me = after.userFranchiseId
    expect(after.decisions.some((d) => d.kind === 'expansionProtect' && d.mandatory)).toBe(true)
    const list = suggestedList(after, me, 17).slice(0, 16)
    // His own choice in place of the last one.
    const mine = exposed(after, me).at(-1)!.id
    const listed = protectPlayers(after, [...list, mine])
    expect(listed.decisions.some((d) => d.kind === 'expansionProtect')).toBe(false)
    const opened = next(listed)
    const x = opened.acquisition.expansion!
    expect(x.done).toBe(true)
    expect(x.selections.length).toBeGreaterThan(20)
    const lost = x.selections.filter((m) => m.from === me).map((m) => m.playerId)
    for (const id of [...list, mine]) expect(lost).not.toContain(id)
    for (const f of listed.franchises) expect(x.selections.filter((m) => m.from === f.id).length).toBeLessThanOrEqual(x.draft!.lose)
    for (const m of x.selections) {
      const p = opened.players.find((q) => q.id === m.playerId)!
      expect(p.moves!.at(-1)).toMatchObject({ how: 'expansion', from: m.from, teamId: m.teamId })
      expect(p.moves!.filter((o) => o.how !== 'expansion' && o.year === x.year && o.teamId === m.teamId)).toHaveLength(0)
      expect(coversYear(p.contract, x.year)).toBe(true)
    }
    expect(opened.events.news.some((n) => n.id === `news-expansion-draft-${x.year}`)).toBe(true)
  }, 300_000)

  it('puts the new clubs where the league decided in the Draft, with their extra picks', () => {
    const fresh = after.acquisition.expansion!.teamIds
    const first = draftOrder(after, 'NFL-Style', 3)
    expect(first).toHaveLength(3 * 32)
    expect([...first.slice(0, 2)].sort()).toEqual([...fresh].sort())
    expect(first[32]).toBe(first[1]) // they take turns
    expect([...first.slice(30, 32)].sort()).toEqual([...fresh].sort())
    const at = (rookies: 'middle' | 'last') => draftOrder({ ...after, acquisition: { ...after.acquisition, expansion: { ...after.acquisition.expansion!, rookies, extraPicks: false } } }, 'NFL-Style', 1)
    expect(at('middle').indexOf(fresh[0]!)).toBe(14)
    expect(at('last').indexOf(fresh[0]!)).toBe(28)
    const d = { year: after.clock.leagueYear, format: 'NFL-Style', rounds: 3, order: first, sizes: [32, 32, 32], next: 0, selections: [], done: false }
    expect(slotAt(after, d, 31)).toMatchObject({ round: 1, at: 31, pick: { extra: true } })
    expect(slotAt(after, d, 32)).toMatchObject({ round: 2, at: 0, pick: { round: 2 } })
    expect(roundPicks(after, after.clock.leagueYear, 1)).toHaveLength(32)
    expect(picksOf(after, fresh[0]!).filter((p) => p.year === after.clock.leagueYear && p.round === 1)).toHaveLength(2)
  })

  it('plays the season with full rosters', () => {
    let s = after
    while (s.clock.phase !== 'RegularSeason') s = next(s)
    const n = Object.values(s.league.universe.roster).reduce((a, b) => a + (b ?? 0), 0)
    for (const id of s.acquisition.expansion!.teamIds) expect(s.players.filter((p) => p.teamId === id).length).toBeGreaterThanOrEqual(n)
    for (const f of s.franchises) expect(s.season!.games.some((g) => g.homeId === f.id || g.awayId === f.id)).toBe(true)
    const d = s.acquisition.draft!
    expect(d.sizes?.[0]).toBe(32)
    s = next(s)
    expect(Object.keys(s.season!.standings)).toHaveLength(30)
  }, 600_000)
})
