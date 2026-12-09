import { describe, expect, it } from 'vitest'
import { RULE_CATALOG } from '@/data/rules/catalog'
import type { RulesState } from '@/types/game'
import { competitionRules } from './competition'
import { getRule, hasRule, initialRules, isActive, isOptionAvailable, numberRule, resolveBound, type RulesView } from './rules'

const view = (edit: (r: RulesState) => RulesState = (r) => r, completed: Record<string, unknown> = {}): RulesView => ({
  rules: edit(initialRules()),
  events: { completed } as RulesView['events'],
  franchises: Array.from({ length: 6 }),
})
const withValues = (values: Record<string, unknown>) => (r: RulesState): RulesState => ({ ...r, enacted: { ...r.enacted, ...values } as RulesState['enacted'] })

describe('rules catalog', () => {
  it('has unique ids and initial values inside their bounds and options', () => {
    expect(new Set(RULE_CATALOG.map((d) => d.id)).size).toBe(RULE_CATALOG.length)
    const v = view()
    for (const d of RULE_CATALOG) {
      if (d.kind === 'options') expect(d.options).toContain(d.initial)
      if (d.kind === 'boolean') expect(typeof d.initial).toBe('boolean')
      if (d.kind === 'number' && d.initial !== null) {
        expect(d.initial as number).toBeGreaterThanOrEqual(resolveBound(v, d.min))
        expect(d.initial as number).toBeLessThanOrEqual(resolveBound(v, d.max))
      }
      if (d.kind === 'number' && d.initial === null) expect(d.noneLabel ?? d.requires.length).toBeTruthy()
    }
  })

  it('references only rules that exist', () => {
    for (const d of RULE_CATALOG) {
      const reqs = [...d.requires, ...Object.values(d.kind === 'options' ? (d.optionRequires ?? {}) : {}).flat()]
      for (const r of reqs) if ('rule' in r) expect(() => getRule(r.rule)).not.toThrow()
    }
  })
})

describe('the 1890 rulebook', () => {
  it('starts every rule at its catalog value', () => {
    const r = initialRules()
    expect(r.enacted.TOUCHDOWN_POINTS).toBe(4)
    expect(r.enacted.FIELD_GOAL_POINTS).toBe(5)
    expect(r.enacted.DOWNS_PER_SERIES).toBe(3)
    expect(r.enacted.FORWARD_PASS_ALLOWED).toBe(false)
    expect(r.enacted.SALARY_CAP).toBeNull()
  })

  it('gives the 1890 competition rules', () => {
    expect(competitionRules(view())).toEqual({
      regularSeasonGames: 6,
      preseasonGames: 0,
      byeWeeks: 0,
      championshipFormat: 'none',
      playoffTeams: 4,
      draftEnabled: false,
      officialsPerGame: 2,
    })
  })

  it('needs a concept before a concept rule is in force', () => {
    expect(isActive(view(), 'FORWARD_PASS_ALLOWED')).toBe(false)
    expect(isActive(view(undefined, { FORWARD_PASS: {} }), 'FORWARD_PASS_ALLOWED')).toBe(true)
  })

  it('needs the technology for technology rules', () => {
    expect(isActive(view(), 'HOME_BLACKOUT')).toBe(false)
    expect(isActive(view(undefined, { TV_FOOTBALL: {} }), 'HOME_BLACKOUT')).toBe(true)
  })
})

describe('dependent rules', () => {
  it('stay inactive, keeping their values, until the parent is on', () => {
    const off = view(undefined, { FORWARD_PASS: {} })
    expect(isActive(off, 'PASSING_FREEDOM')).toBe(false)
    expect(numberRule(off, 'PASSING_FREEDOM', 0)).toBe(0)
    const on = view(withValues({ FORWARD_PASS_ALLOWED: true }), { FORWARD_PASS: {} })
    expect(isActive(on, 'PASSING_FREEDOM')).toBe(true)
    expect(numberRule(on, 'PASSING_FREEDOM', 0)).toBe(1)
  })

  it('go inactive with an inactive parent, even if its value would qualify', () => {
    // Forward pass set true but its concept undiscovered: the parent is out of force, so are its dependents.
    expect(isActive(view(withValues({ FORWARD_PASS_ALLOWED: true })), 'PASSING_FREEDOM')).toBe(false)
  })

  it('gates individual options', () => {
    expect(isOptionAvailable(view(), 'GOALPOST_LOCATION', 'End Line')).toBe(false)
    expect(isOptionAvailable(view(withValues({ END_ZONE_DEPTH: 10 })), 'GOALPOST_LOCATION', 'End Line')).toBe(true)
    expect(isOptionAvailable(view(), 'SUBSTITUTION_RULE', 'No Re-entry')).toBe(true)
    expect(isOptionAvailable(view(), 'SUBSTITUTION_RULE', 'Unlimited')).toBe(false)
  })

  it('resolves bounds from other rules and league size', () => {
    const v = view()
    const kickoff = getRule('KICKOFF_LOCATION')
    expect(kickoff.kind === 'number' && resolveBound(v, kickoff.max)).toBe(55) // half of a 110-yard field
    expect(resolveBound(v, { rule: 'PLAYERS_ON_FIELD' })).toBe(11)
    expect(resolveBound(v, { leagueSize: true })).toBe(6)
  })

  it('reads in-force effects for events and settings', () => {
    expect(hasRule(view(), 'DRAFT_FORMAT')).toBe(false)
    expect(hasRule(view(), 'TOUCHDOWN_POINTS')).toBe(true)
    expect(hasRule(view(), 'NOT_A_RULE')).toBe(false)
  })
})

describe('rosters', () => {
  it('fill to the 1890 maximum roster size', async () => {
    const { getEra } = await import('@/data/eras')
    const perTeam = Object.values(getEra(1890).universe.roster).reduce((t, n) => t + (n ?? 0), 0)
    expect(perTeam).toBe(initialRules().enacted.MAX_ROSTER_SIZE)
  })
})

describe('discovery gates (Draft 14)', () => {
  it('gates only on events the game defines', async () => {
    const { getEventDefinition } = await import('@/data/events')
    for (const d of RULE_CATALOG) {
      const reqs = [...d.requires, ...Object.values(d.kind === 'options' ? (d.optionRequires ?? {}) : {}).flat()]
      for (const r of reqs) if ('event' in r) expect(!!getEventDefinition(r.event), `${d.id} → ${r.event}`).toBe(true)
    }
  })

  it('leaves options marked Game start ungated', () => {
    const v = view()
    for (const o of ['Reserve']) expect(isOptionAvailable(v, 'FREE_AGENCY', o)).toBe(true)
    for (const o of ['Limited Stoppages', 'Traditional', 'Extended Stoppages', 'Stop After Every Play']) expect(isOptionAvailable(v, 'CLOCK_STOPPAGE_RULES', o)).toBe(true)
    expect(isOptionAvailable(v, 'FREE_AGENCY', 'Limited')).toBe(false)
  })
})
