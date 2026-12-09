import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import type { GameState } from '@/types/game'
import { buildOptions } from '../league/difficulty'
import { createNewGame } from '../league/newGame'
import { advance } from '../phases/advance'
import { enactPendingRules, setPendingRule } from '../rules/edit'
import { finishYear, nextPhase, SUPPORTED } from '../testSupport'
import { lostTrustPenalty, ruleConditions } from './conditions'
import { targetRelations } from './relations'
import {
  canOfferPackage, considerStrike, endStrike, offerPackage, packageIssues, packagePreview, poorYears, settlementChance, strikeChance, strikeWeek,
} from './strikes'

const start = (seed = 42) =>
  createNewGame(
    { startYear: 1890, cityId: 'canton-oh', teamLocationName: 'Canton', leagueName: 'The League', teamCount: 6, options: buildOptions('normal', getEra(1890)) },
    seed,
  )
const withLabor = (s: GameState, edit: Partial<NonNullable<GameState['leagueFinances']>['labor']>): GameState => ({
  ...s,
  leagueFinances: { ...s.leagueFinances!, labor: { ...s.leagueFinances!.labor, ...edit } },
})
const done = (s: GameState, ...ids: string[]): GameState => ({
  ...s,
  events: { ...s.events, completed: { ...s.events.completed, ...Object.fromEntries(ids.map((id) => [id, {} as never])) } },
})
/** A league ripe for a strike: two poor years, organized players with some leverage. */
function unhappy(s: GameState): GameState {
  const lf = s.leagueFinances!
  const history = [{ ...(lf.history.at(-1) ?? ({} as never)), year: s.clock.leagueYear - 1, labor: { relations: 10 } as never }]
  return { ...withLabor(s, { relations: 10, bargainingPower: 40, collectiveAction: true }), leagueFinances: { ...withLabor(s, { relations: 10, bargainingPower: 40, collectiveAction: true }).leagueFinances!, history } }
}
/** Force a strike to begin, whatever the dice say. */
function striking(s: GameState): GameState {
  for (let i = 0; i < 50; i++) {
    const t = considerStrike({ ...s, rngState: (s.rngState + i * 7919) >>> 0 })
    if (t.leagueFinances!.labor.strike) return t
  }
  throw new Error('no strike')
}

describe('working conditions from the rules', () => {
  it('are neutral under the 1890 rules and move with employment rules', () => {
    const s = start()
    expect(ruleConditions(s)).toBe(0)
    const reserve = { ...s, rules: { ...s.rules, enacted: { ...s.rules.enacted, FREE_AGENCY: 'Reserve' } } }
    expect(ruleConditions(reserve)).toBeLessThan(0)
    const minWage = done({ ...s, rules: { ...s.rules, enacted: { ...s.rules.enacted, MINIMUM_SALARY: 2 } } }, 'MINIMUM_SALARY_DISCOVERY')
    expect(ruleConditions(minWage)).toBeGreaterThan(0)
    expect(targetRelations(minWage).target).toBeGreaterThan(targetRelations(s).target)
  })

  it('cost Lost Trust when a benefit is taken back', () => {
    let s = done(start(), 'MINIMUM_SALARY_DISCOVERY')
    s = enactPendingRules(setPendingRule(s, 'MINIMUM_SALARY', 2))
    expect(lostTrustPenalty(s.leagueFinances!.labor)).toBe(0)
    s = enactPendingRules(setPendingRule(s, 'MINIMUM_SALARY', null))
    expect(lostTrustPenalty(s.leagueFinances!.labor)).toBeGreaterThan(0)
  })
})

describe('strike eligibility', () => {
  it('needs strikes allowed, leverage and sustained poor relations', () => {
    expect(strikeChance(start())).toBe(0)
    const ripe = unhappy(start())
    expect(poorYears(ripe)).toBe(2)
    expect(strikeChance(ripe)).toBeGreaterThan(0)
    expect(strikeChance(withLabor(ripe, { bargainingPower: 5 }))).toBe(0)
    expect(strikeChance({ ...ripe, options: { ...ripe.options, allowLaborStoppages: false } })).toBe(0)
    // Possible before players organize, but rarer.
    expect(strikeChance(withLabor(ripe, { collectiveAction: false }))).toBeLessThan(strikeChance(ripe))
  })
})

describe('a strike', () => {
  it('takes most players out, fills rosters with replacements and asks for attention', () => {
    const s = striking(unhappy(start()))
    const strike = s.leagueFinances!.labor.strike!
    const out = s.players.filter((p) => p.unavailability.some((u) => u.sourceId === strike.id))
    expect(out.length).toBe(strike.participants)
    expect(strike.participants).toBeGreaterThan(70)
    // Every franchise still has a full available roster.
    const slots = Object.values(s.league.universe.roster).reduce((t, n) => t + (n ?? 0), 0)
    for (const f of s.franchises) {
      expect(s.players.filter((p) => p.teamId === f.id && !p.unavailability.length).length).toBeGreaterThanOrEqual(slots)
    }
    expect(s.decisions.some((d) => d.kind === 'strikeOnset' && !d.mandatory)).toBe(true)
  })

  it('withholds pay, counts unpaid weeks and strike games each week', () => {
    let s = striking(unhappy(start()))
    s = { ...s, clock: { ...s.clock, phase: 'RegularSeason' } }
    const before = s.leagueFinances!.labor
    // A week in which the players stay out (try seeds until the dice keep them out).
    let after = s
    for (let i = 0; i < 50; i++) {
      after = strikeWeek({ ...s, rngState: (s.rngState + i * 104729) >>> 0 })
      if (after.leagueFinances!.labor.strike) break
    }
    const labor = after.leagueFinances!.labor
    expect(before.strike!.unpaidWeeks).toBe(0)
    expect(labor.strike!.unpaidWeeks).toBe(1)
    expect(Object.values(labor.withheldPay).reduce((t, v) => t + v, 0)).toBeGreaterThan(0)
    expect(labor.strikeGames[s.clock.leagueYear]).toBeGreaterThan(0)
  })

  it('settles more readily as unpaid weeks mount', () => {
    const s = withLabor(striking(unhappy(start())), { relations: 10 })
    const later = withLabor(s, { strike: { ...s.leagueFinances!.labor.strike!, unpaidWeeks: 8 } })
    expect(settlementChance(later)).toBeGreaterThan(settlementChance(s))
  })

  it('ends with players back and rosters trimmed to their limits', () => {
    const s = endStrike(striking(unhappy(start())), 'returned')
    const labor = s.leagueFinances!.labor
    expect(labor.strike).toBeNull()
    expect(labor.strikes).toHaveLength(1)
    expect(s.players.some((p) => p.unavailability.some((u) => u.type === 'STRIKE'))).toBe(false)
    for (const f of s.franchises) {
      for (const [pos, n] of Object.entries(s.league.universe.roster)) {
        expect(s.players.filter((p) => p.teamId === f.id && p.position === pos).length).toBeLessThanOrEqual(n ?? 0)
      }
    }
    expect(s.decisions.some((d) => d.kind === 'strikeOnset')).toBe(false)
  })
})

describe('concession packages', () => {
  it('only strike-eligible rules, past annual limits but within bounds', () => {
    const s = done(striking(unhappy(start())), 'MINIMUM_SALARY_DISCOVERY', 'PLAYER_PENSION_DISCOVERY')
    expect(packageIssues(s, [{ ruleId: 'PLAYER_PENSION_CONTRIBUTION', value: 5 }])).toEqual([]) // annual limit is 2
    expect(packageIssues(s, [{ ruleId: 'PLAYER_PENSION_CONTRIBUTION', value: 30 }]).length).toBeGreaterThan(0)
    expect(packageIssues(s, [{ ruleId: 'REGULAR_SEASON_GAMES', value: 5 }]).length).toBeGreaterThan(0)
    const p = packagePreview(s, [{ ruleId: 'MINIMUM_SALARY', value: 3 }])
    expect(p.after).toBeGreaterThan(p.before)
  })

  it('accepted: takes effect now, recorded as a settlement, strike over', () => {
    let s = done(striking(unhappy(start())), 'MINIMUM_SALARY_DISCOVERY')
    s = withLabor(s, { strike: { ...s.leagueFinances!.labor.strike!, unpaidWeeks: 30 } }) // near-certain acceptance
    const { state, accepted } = offerPackage(s, [{ ruleId: 'MINIMUM_SALARY', value: 3 }])
    expect(accepted).toBe(true)
    expect(state.rules.enacted.MINIMUM_SALARY).toBe(3)
    expect(state.rules.history.at(-1)).toMatchObject({ ruleId: 'MINIMUM_SALARY', viaStrikePackage: true })
    expect(state.leagueFinances!.labor.strike).toBeNull()
    expect(state.leagueFinances!.labor.strikes.at(-1)!.settledBy).toBe('package')
  })

  it('rejected: nothing changes, and one offer a week', () => {
    let s = done(striking(unhappy(start())), 'MINIMUM_SALARY_DISCOVERY')
    let r = offerPackage(s, [{ ruleId: 'MINIMUM_SALARY', value: 1 }])
    for (let i = 1; r.accepted && i < 20; i++) r = offerPackage({ ...s, rngState: (s.rngState + i) >>> 0 }, [{ ruleId: 'MINIMUM_SALARY', value: 1 }])
    s = r.state
    expect(r.accepted).toBe(false)
    expect(s.rules.enacted.MINIMUM_SALARY).toBeNull()
    expect(canOfferPackage(s)).toBe(false)
  })
})

describe('in play', () => {
  it('a full season with strikes allowed runs normally when labor is calm', () => {
    const s = finishYear(start(), SUPPORTED)
    expect(s.leagueFinances!.labor.strike).toBeNull()
    expect(advance(nextPhase(s, SUPPORTED), { kind: 'endOfPhase' }).state.clock.leagueYear).toBe(1891)
  })
})
