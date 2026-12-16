import { describe, expect, it } from 'vitest'
import { BASELINE_COLUMNS } from '@/data/gameplayBaselines'
import { getEra } from '@/data/eras'
import { RULE_CATALOG } from '@/data/rules/catalog'
import { OPTION_EFFECTS, RULE_EFFECTS, TEMPLATE_EFFECTS } from '@/data/rules/effects'
import { PROPOSAL_TEXT } from '@/data/rules/proposalText'
import { PROPOSAL_TEMPLATES } from '@/data/rules/proposals'
import type { GameState } from '@/types/game'
import { buildOptions } from '../league/difficulty'
import { createNewGame } from '../league/newGame'
import { enactPendingRules } from './edit'
import { effectiveBaselines, ruleAdjustments } from './effects'
import { proposalImpact, withRuleChange } from './impact'
import { acceptProposal, getProposalTemplate, inRulebook, isOfferable, resolveChanges } from './proposals'
import { initialRules, isRuleId } from './rules'
import { voicesFor } from './voices'
import { createStaffedGame } from '../testSupport'

const base = createNewGame(
  { startYear: 1890, cityId: 'canton-oh', teamLocationName: 'Canton', leagueName: 'The League', teamCount: 6, options: buildOptions('normal', getEra(1890)) },
  42,
)
const T = (id: string) => getProposalTemplate(id)!
const EVERY_EVENT = Object.fromEntries(
  [...RULE_CATALOG.flatMap((d) => [...d.requires, ...(d.kind === 'options' ? Object.values(d.optionRequires ?? {}).flat() : [])]), ...PROPOSAL_TEMPLATES.flatMap((t) => t.requires),
    ...['LEATHER', 'PADDING', 'HARD', 'MASK', 'MODERN', 'IMPACT', 'POSITION', 'OUTER'].map((h) => ({ event: `HELMET_${h}` }))]
    .flatMap((r) => ('event' in r ? [[r.event, {} as never]] : [])),
)
/** A league under the rulebook of a start year, with every discovery made. */
const league = (year: number): GameState => ({
  ...base, clock: { ...base.clock, leagueYear: year }, league: { ...base.league, foundedYear: year }, rules: initialRules(year), events: { ...base.events, completed: EVERY_EVENT },
})
const YEARS = [1890, 1920, 1933, 1966, 1983, 2026]
const proposalFor = (s: GameState, id: string) => ({ id: `proposal-1-0-0-${id}`, templateId: id, proponent: 'Fans', offeredOn: s.clock.date, changes: resolveChanges(T(id), s.rules.enacted)! })
const adopt = (s: GameState, id: string) => withRuleChange(s, proposalFor(s, id))

describe('rule effects', () => {
  it('leave a league that has changed nothing exactly on its start year baselines', () => {
    for (const [year, column] of BASELINE_COLUMNS) {
      expect(effectiveBaselines(league(year))).toEqual(column)
      const a = ruleAdjustments(league(year))
      expect([a.fairCatch, a.returnerInjury, a.attendance, a.tvValue, a.localTvValue, a.commercialSeconds]).toEqual([1, 1, 1, 1, 1, 0])
    }
  })

  it('name real rules and proposals', () => {
    for (const id of [...Object.keys(RULE_EFFECTS), ...Object.keys(OPTION_EFFECTS)]) expect(isRuleId(id), id).toBe(true)
    for (const id of [...Object.keys(TEMPLATE_EFFECTS), ...Object.keys(PROPOSAL_TEXT)]) expect(T(id), id).toBeTruthy()
  })

  it('move the football the way the rule says', () => {
    const s = league(1966)
    const b = effectiveBaselines(s)
    const blount = effectiveBaselines(adopt(s, 'RESTRICT_DOWNFIELD_CONTACT'))
    expect(blount.PASS_COMPLETION_RATE).toBeGreaterThan(b.PASS_COMPLETION_RATE)
    expect(blount.PASS_INTERCEPTION_RATE).toBeLessThan(b.PASS_INTERCEPTION_RATE)
    const wedge = effectiveBaselines(adopt(league(1890), 'P095'))
    expect(wedge.GAME_INJURY_RATE).toBeLessThan(effectiveBaselines(league(1890)).GAME_INJURY_RATE)
    expect(wedge.INJURY_SEVERITY.reduce((x, y) => x + y, 0)).toBeCloseTo(1)
    const official = effectiveBaselines(adopt(s, 'P077'))
    expect(official.OFFICIATING_DETECTION_RATE).toBeGreaterThan(b.OFFICIATING_DETECTION_RATE)
    expect(official.OFFICIATING_DETECTION_RATE).toBeLessThan(1)
  })

  it('abolishing the fair catch nearly ends it, and bringing it back restores it', () => {
    const s = league(1933)
    const gone = adopt(s, 'KICK_018')
    expect(ruleAdjustments(gone).fairCatch).toBeLessThan(0.1)
    expect(ruleAdjustments(gone).returnerInjury).toBeGreaterThan(1)
    const back = ruleAdjustments(adopt(gone, 'KICK_019'))
    expect(back.fairCatch).toBeCloseTo(1, 2)
    expect(back.returnerInjury).toBeCloseTo(1, 2)
  })

  it('kicking balls and tees touch only kicks', () => {
    const s = league(1966)
    const tee = effectiveBaselines(adopt(s, 'KICKING_TEES'))
    expect(tee.FIELD_GOAL_DISTANCE_EFFECT).toBeGreaterThan(effectiveBaselines(s).FIELD_GOAL_DISTANCE_EFFECT)
    expect(tee.PASS_COMPLETION_RATE).toBe(effectiveBaselines(s).PASS_COMPLETION_RATE)
  })
})

describe('what the owner reads', () => {
  it('covers every proposal', () => {
    for (const t of PROPOSAL_TEMPLATES) {
      const x = PROPOSAL_TEXT[t.id]
      for (const k of ['title', 'means', 'today', 'for', 'against'] as const) expect(x?.[k], `${t.id} ${k}`).toBeTruthy()
    }
  })

  it('shows an effect for every proposal but the few that truly have none', () => {
    const none = new Set<string>()
    for (const y of YEARS) {
      const s = league(y)
      for (const t of PROPOSAL_TEMPLATES) if (isOfferable(s, t) && !proposalImpact(s, proposalFor(s, t.id)).length) none.add(t.id)
    }
    // Wider posts help nobody once kickers hardly miss (2026).
    expect([...none].sort()).toEqual(['KBALL_INTRO', 'KICK_004'])
  })

  it('never shows a number', () => {
    for (const t of PROPOSAL_TEMPLATES) for (const y of YEARS) {
      const s = league(y)
      if (resolveChanges(t, s.rules.enacted)) expect(proposalImpact(s, proposalFor(s, t.id)).flat().join(' ')).not.toMatch(/\d/)
    }
  })

  it('the raised-hand fair catch: fewer hurt returners, more fair catches', () => {
    const s = league(1890)
    const lines = proposalImpact(s, proposalFor(s, 'KICK_017')).map((l) => l.join(' '))
    expect(lines).toContain('Injuries to kick returners Fewer a little')
    expect(lines.some((l) => l.startsWith('Fair catches More'))).toBe(true)
  })
})

describe('who argues', () => {
  const staffed = createStaffedGame({ startYear: 1890, cityId: 'canton-oh', teamLocationName: 'Canton', leagueName: 'The League', teamCount: 6, options: buildOptions('normal', getEra(1890)) }, 42)

  it('names two different people for every proposal, real ones for coaches and players', () => {
    for (const t of PROPOSAL_TEMPLATES) {
      const v = voicesFor(staffed, `x-${t.id}`, t.id)
      for (const side of [v.for, v.against]) expect(side.name && side.role, t.id).toBeTruthy()
      expect(v.for.name, t.id).not.toBe(v.against.name)
      if (v.for.playerId) expect(staffed.players.find((p) => p.id === v.for.playerId)!.teamId).toBe(v.for.teamId)
    }
    const coach = voicesFor(staffed, 'x-KICK_017', 'KICK_017').for
    expect(staffed.coaches.some((c) => `${c.firstName} ${c.lastName}` === coach.name && c.teamId === coach.teamId && c.role === 'HC')).toBe(true)
  })

  it('works before anyone is hired or signed', () => {
    const bare = { ...staffed, players: [], coaches: [], gms: [] }
    for (const t of PROPOSAL_TEMPLATES) expect(voicesFor(bare, 'x', t.id).for.name).toBeTruthy()
  })
})

describe('what can be proposed', () => {
  const past = (s: GameState): GameState => ({ ...s, clock: { ...s.clock, leagueYear: s.clock.leagueYear + 12 } })

  it('not what has already been adopted', () => {
    const s = league(1890)
    expect(isOfferable(s, T('P095'))).toBe(true)
    let after = { ...s, rules: { ...s.rules, proposals: [proposalFor(s, 'P095')] } }
    after = enactPendingRules(acceptProposal(after, after.rules.proposals[0]!.id))
    expect(inRulebook(after, 'P095')).toBe(true)
    expect(isOfferable(past(after), T('P095'))).toBe(false)
    expect(after.events.news[0]!.headline).toBe('New Rule: Ban the flying wedge')
  })

  it('not what was already law when the league began', () => {
    expect(isOfferable(league(2026), T('P095'))).toBe(false)
    expect(isOfferable(league(1966), T('RESTRICT_DOWNFIELD_CONTACT'))).toBe(true)
    expect(isOfferable(league(2026), T('BAN_ASSISTING_RUNNER'))).toBe(true)
  })

  it('the fair catch can be abolished, and only then brought back', () => {
    const s = league(1933)
    expect(isOfferable(s, T('KICK_018'))).toBe(true)
    expect(isOfferable(s, T('KICK_019'))).toBe(false)
    expect(isOfferable(past(adopt(s, 'KICK_018')), T('KICK_019'))).toBe(true)
  })

  it('not where the wording would be wrong', () => {
    expect(isOfferable(league(1890), T('P075'))).toBe(true) // two officials, toward five
    expect(isOfferable(league(1983), T('P075'))).toBe(false) // seven already
    expect(isOfferable(league(1966), T('SCORING_1898_TOUCHDOWN_POINTS'))).toBe(false) // worth six already
    expect(isOfferable(league(1890), T('TEAM_TIMEOUT_INTRO'))).toBe(true) // none yet: three at once
  })

  it('leaves every start year something to argue about', () => {
    for (const y of YEARS) expect(PROPOSAL_TEMPLATES.filter((t) => isOfferable(league(y), t)).length, String(y)).toBeGreaterThan(10)
  })
})
