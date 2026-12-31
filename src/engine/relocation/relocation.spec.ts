import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import { REAL_VENUES } from '@/data/venues'
import { getCity } from '@/data/cities'
import type { GameState } from '@/types/game'
import { warmth } from '../finance/estimators'
import { oneTimeOf } from '../finance/projection'
import { buildOptions } from '../league/difficulty'
import { createStaffedGame, finishYear, SUPPORTED } from '../testSupport'
import { affiliatedPct, groupEntries } from '../world/fans'
import { growWorld } from '../world/demographics'
import { catchUpCollege } from '../world/college'
import { populationsAgo } from '../world/past'
import { createRng } from '../util/rng'
import { mapDots, mapMarkers } from './map'
import { fansAround, lastMove, moveBlocked, moveVenues, relocate, type MovePlan } from './move'
import { adviceText, adviseRelocation, dropRelocationAdvice, homeReasons, moveCase, moveCases, moveReasons, reviewClubs, suggestedCities } from './review'
import { openCities } from './places'
import { milesBetween } from './outlook'
import { roomIn } from '../world/room'

// Relocation (Jeff, Dec 31).

const start = () => createStaffedGame({ startYear: 1920, cityId: 'canton-oh', teamLocationName: 'Canton', leagueName: 'L', teamCount: 8, options: buildOptions('normal', getEra(1920)) }, 11)
const s: GameState = finishYear(start(), SUPPORTED)
const me = s.userFranchiseId
const plan = (g: GameState, teamId: string, cityId: string, more: Partial<MovePlan> = {}): MovePlan => {
  const c = moveCase(g, teamId, cityId)!
  const team = g.franchises.find((f) => f.id === teamId)!
  return { teamId, cityId: c.there.cityId, quote: c.quote, venue: moveVenues(g, team, c.there.cityId, c.there.crowd)[0]!, name: getCity(cityId).name, mascot: team.mascot, abbreviation: 'XYZ', realign: false, ...more }
}

describe('what places are like', () => {
  it('growth looks back only: the last ten years, from the census before the game and from its own record after', () => {
    const before = populationsAgo(s.world)
    expect(before.get('06037')!).toBeLessThan(s.world.counties['06037']!.group.population * 0.8) // Los Angeles boomed
    let w = s.world
    for (let y = 1; y <= 12; y++) w = growWorld(w, s.world.year + y, createRng(y))
    expect(w.past).toHaveLength(10)
    expect(populationsAgo(w).get('06037')).toBe(w.past![0]!.pops[groupEntries(w).findIndex((e) => e.key === '06037')])
  })

  it('football interest follows the colleges, and an older save catches up once, away from its clubs', () => {
    const pct = (id: string) => s.world.counties[s.world.cities[id]!.metro]!.group.footballFanPct
    expect(pct('new-haven-ct')).toBeGreaterThan(pct('las-vegas-nv') * 1.5)
    const { college: _, ...old } = s.world
    const once = catchUpCollege(old, s.franchises.map((f) => f.cityId))
    expect(once.college).toBe(true)
    expect(once.counties[s.world.cities['canton-oh']!.metro]).toBe(old.counties[s.world.cities['canton-oh']!.metro])
    expect(catchUpCollege(once, [])).toBe(once)
  })

  it('lists each place once, and every stadium stands in a listed city', () => {
    const list = openCities(s)
    expect(new Set(list.map((c) => s.world.cities[c]!.metro)).size).toBe(list.length)
    for (const v of REAL_VENUES) expect(s.world.cities[v.cityId], v.name).toBeDefined()
  })

  it('puts everyone on the map', () => {
    const people = mapDots(s).reduce((t, d) => t + d.people, 0)
    const all = groupEntries(s.world).reduce((t, e) => t + e.group.population, 0)
    expect(people / all).toBeGreaterThan(0.999)
    expect(mapMarkers(s, me, ['new-york-ny'], null).slice(0, 2).map((m) => m.kind)).toEqual(['home', 'suggest'])
  })
})

describe('advice', () => {
  it('ranks the owner first and explains itself', () => {
    const clubs = reviewClubs(s)
    expect(clubs[0]!.team.id).toBe(me)
    expect(clubs).toHaveLength(s.franchises.length)
    const home = homeReasons(s, me)
    expect(home.pros.length + home.cons.length).toBeGreaterThan(1)
    for (const c of suggestedCities(s, me)) expect(moveReasons(s, c).verdict).not.toBe('')
  })

  it('finds Los Angeles too far away in 1921: days on the train', () => {
    const c = moveCase(s, me, 'los-angeles-ca')!
    expect(c.verdict).toBe('no')
    expect(c.there.roadLoss).toBeGreaterThan(0.2)
    expect(moveReasons(s, c).cons.join(' ')).toMatch(/2,\d00 miles|1,\d00 miles/)
  })

  it('puts at most one club forward, not every year, and drops it when the New Year is over', () => {
    const settled: GameState = { ...s, franchises: s.franchises.map((f) => ({ ...f, seasons: Array.from({ length: 8 }, (_, i) => ({ ...f.seasons[0]!, year: 1913 + i })) })) }
    const strong = settled.franchises.some((f) => suggestedCities(settled, f.id)[0]?.verdict === 'strong')
    const once = adviseRelocation(settled)
    const asked = once.decisions.filter((d) => d.kind === 'relocationAdvice')
    expect(asked.length).toBe(strong ? 1 : 0)
    if (!asked.length) return
    expect(asked[0]!.mandatory).toBe(false)
    expect(adviceText(once, asked[0]!)).toContain(' ')
    // Told Not Now, the same club isn't brought up again for ten years.
    expect(once.events.suggestionCooldowns[`relocation:${String(asked[0]!.refs.teamId)}`]).toBe(s.clock.leagueYear + 10)
    const next = dropRelocationAdvice(once)
    expect(next.decisions.some((d) => d.kind === 'relocationAdvice')).toBe(false)
    expect(adviseRelocation(next).decisions.some((d) => d.kind === 'relocationAdvice')).toBe(false)
  })

  it('keeps clubs apart once travel is easy, and lets neighbors be in the train age (Jeff, Dec 31)', () => {
    expect(roomIn(s, 'akron-oh', me).tooClose).toBe(s.franchises.some((f) => f.id !== me && f.cityId === 'akron-oh'))
    const later = createStaffedGame({ startYear: 1983, cityId: 'new-orleans-la', teamLocationName: 'New Orleans', leagueName: 'L', teamCount: 28, options: buildOptions('normal', getEra(1983)) }, 5)
    const mine = later.userFranchiseId
    expect(roomIn(later, 'newark-nj', mine).tooClose).toBe(true)
    expect(moveCase(later, mine, 'newark-nj')!.verdict).toBe('no')
    const list = suggestedCities(later, mine)
    for (const c of list) for (const f of later.franchises) if (f.id !== mine) expect(milesBetween(c.there.cityId, f.cityId)).toBeGreaterThan(60)
    // Stronger words for worse ideas, and the clubs it names come with their cities.
    const tiny = moveReasons(later, moveCase(later, mine, 'aberdeen-sd')!)
    const slc = moveReasons(later, moveCase(later, mine, 'salt-lake-city-ut')!)
    expect(tiny.verdict).toMatch(/Absolutely not/)
    expect(slc.verdict).not.toBe(tiny.verdict)
    expect(slc.verdict).not.toMatch(/Absolutely/)
    expect(slc.pros.join(' ')).toContain('Denver')
    if (moveCase(later, mine, 'salt-lake-city-ut')!.verdict !== 'strong') expect(slc.cons.length).toBeGreaterThan(2)
  }, 120_000)

  it('has nothing to offer with standardized cities', () => {
    const std = { ...s, options: { ...s.options, standardCities: true } }
    expect(moveCases(std, me)).toEqual([])
    expect(moveBlocked(std, me)).toMatch(/standardized/)
  })
})

describe('a move', () => {
  const to = 'new-york-ny'
  const p = plan(s, me, to)
  const after = relocate(s, p)
  const was = s.franchises.find((f) => f.id === me)!
  const is = after.franchises.find((f) => f.id === me)!

  it('takes the club, its name and its home', () => {
    expect(is.cityId).toBe(to)
    expect(is.name).toBe('New York')
    expect(after.finances[me]!.stadium.name).toBe(p.venue.stadium.name)
    expect(lastMove(is)).toMatchObject({ year: s.clock.leagueYear, from: 'canton-oh', to, name: 'Canton' })
    expect(after.events.news[0]!.headline).toContain('Canton')
  })

  it('finds only modest grounds to rent where no real stadium stands', () => {
    const local = moveVenues(s, was, 'newark-nj', 500_000).find((v) => v.id === 'local')!
    expect(local.stadium.capacity).toBeLessThan(30_000)
  })

  it('leaves nearly every fan behind, and never more fans than there are', () => {
    expect(fansAround(after.world, is, 'canton-oh')).toBeLessThan(fansAround(s.world, was, 'canton-oh') * 0.1)
    expect(fansAround(after.world, is, to)).toBeGreaterThan(fansAround(s.world, was, to))
    expect(is.fans.national.casualFanPct).toBeLessThanOrEqual(was.fans.national.casualFanPct * 0.5)
    for (const e of groupEntries(after.world)) expect(affiliatedPct(after.world, after.franchises, e)).toBeLessThanOrEqual(e.group.leagueFanPct + 1e-9)
  })

  it('charges it once, as one-time money that lenders look past', () => {
    const [a, b] = [s.finances[me]!, after.finances[me]!]
    expect(b.cash).toBe(a.cash - p.quote.net - Math.min(p.venue.cost, Math.max(0, a.cash - p.quote.net)))
    expect(oneTimeOf(b)).toBe(p.quote.assistance + p.quote.salvage - p.quote.cost)
    expect(p.quote.cost).toBeGreaterThan(0)
  })

  it('has to win the new town over, year by year', () => {
    expect(warmth(is, s.clock.leagueYear)).toBeLessThan(0.5)
    expect(warmth(is, s.clock.leagueYear + 4)).toBeGreaterThan(warmth(is, s.clock.leagueYear))
    expect(warmth(is, s.clock.leagueYear + 20)).toBe(1)
    expect(warmth(was, s.clock.leagueYear)).toBe(1)
  })

  it('can happen once a year, only in the New Year, and never to the same place', () => {
    expect(moveBlocked(after, me)).toMatch(/just arrived/)
    expect(relocate(after, plan(after, me, 'chicago-il'))).toBe(after)
    expect(moveBlocked(s, me, 'massillon-oh')).toMatch(/already plays here/)
    expect(moveBlocked({ ...s, clock: { ...s.clock, phase: 'FreeAgency' } }, me)).toMatch(/Start of League Year/)
  })

  it('pays part of the help back for leaving early', () => {
    const later: GameState = { ...after, clock: { ...after.clock, leagueYear: s.clock.leagueYear + 2 } }
    const q = moveCase(later, me, 'philadelphia-pa')!.quote
    expect(q.repay).toBeGreaterThan(0)
    expect(q.repay).toBeLessThan(lastMove(is)!.assistance)
  })

  it('plays on: the season and the books go through', () => {
    const done = finishYear(after, SUPPORTED)
    const rec = done.finances[me]!.history.at(-1)!
    expect(rec.oneTime).toBe(p.quote.assistance + p.quote.salvage - p.quote.cost)
    expect(rec.revenue.tickets).toBeGreaterThan(0)
  })
})
