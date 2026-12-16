import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import type { GameState } from '@/types/game'
import { buildOptions } from '../league/difficulty'
import { createNewGame } from '../league/newGame'
import { finishYear, SUPPORTED } from '../testSupport'
import { enactPendingRules } from './edit'
import { acceptProposal, getProposalTemplate, isOfferable, offerProposal, rejectProposal, resolveChanges } from './proposals'
import { getRule, resolveBound } from './rules'
import { validatePending } from './validate'

const start = (seed = 42) =>
  createNewGame(
    { startYear: 1890, cityId: 'canton-oh', teamLocationName: 'Canton', leagueName: 'The League', teamCount: 6, options: buildOptions('normal', getEra(1890)) },
    seed,
  )
const T = (id: string) => getProposalTemplate(id)!
const done = (s: GameState, ...ids: string[]): GameState => ({
  ...s,
  events: { ...s.events, completed: { ...s.events.completed, ...Object.fromEntries(ids.map((id) => [id, {} as never])) } },
})
/** Put a template on the table directly, as if offered. */
const offered = (s: GameState, id: string): GameState => ({
  ...s,
  rules: {
    ...s.rules,
    proposals: [...s.rules.proposals, { id: `p-${id}`, templateId: id, proponent: 'Fans', changes: resolveChanges(T(id), s.rules.enacted)!, offeredOn: s.clock.date }],
  },
})

describe('proposal templates', () => {
  it('resolve deltas, sets and targets against the configuration', () => {
    const e = start().rules.enacted
    expect(resolveChanges(T('BAN_INTERLOCKED_BLOCKING'), e)).toEqual([{ ruleId: 'BLOCKING_FREEDOM', value: 7 }])
    expect(resolveChanges(T('SCORING_1898_TOUCHDOWN_POINTS'), e)).toEqual([{ ruleId: 'TOUCHDOWN_POINTS', value: 5 }])
    // Toward a target, one official a year (the annual limit).
    expect(resolveChanges(T('P075'), e)).toEqual([{ ruleId: 'OFFICIAL_COUNT', value: 3 }])
    // Nothing to change: not a proposal.
    expect(resolveChanges(T('SCORING_1884_TOUCHDOWN_POINTS'), e)).toBeNull()
  })

  it('are offered only when their gates are met and the change would be valid', () => {
    const s = start()
    expect(isOfferable(s, T('BAN_INTERLOCKED_BLOCKING'))).toBe(true)
    expect(isOfferable(s, T('SCORING_1884_TOUCHDOWN_POINTS'))).toBe(false)
    expect(isOfferable(s, T('P088'))).toBe(false) // needs leather helmets
    expect(isOfferable(done(s, 'HELMET_LEATHER'), T('P088'))).toBe(true)
    expect(isOfferable(s, T('REMOVE_PASS_DISTANCE_LIMIT'))).toBe(false) // passing not legal
  })
})

describe('accepting and rejecting', () => {
  it('accepting adds the changes to the pending batch, enacted next March 1 with the proposal recorded', () => {
    let s = acceptProposal(offered(start(), 'BAN_INTERLOCKED_BLOCKING'), 'p-BAN_INTERLOCKED_BLOCKING')
    expect(s.rules.proposals).toEqual([])
    expect(s.rules.pending).toEqual([{ ruleId: 'BLOCKING_FREEDOM', value: 7, proposalIds: ['p-BAN_INTERLOCKED_BLOCKING'] }])
    expect(validatePending(s)).toEqual([])
    s = enactPendingRules(s)
    expect(s.rules.enacted.BLOCKING_FREEDOM).toBe(7)
    expect(s.rules.history.at(-1)!.proposalIds).toEqual(['p-BAN_INTERLOCKED_BLOCKING'])
  })

  it('combines several proposals on one composite rule', () => {
    let s = offered(offered(start(), 'P095'), 'P096')
    s = acceptProposal(acceptProposal(s, 'p-P095'), 'p-P096')
    expect(s.rules.pending).toEqual([{ ruleId: 'CONTACT_SAFETY', value: 10, proposalIds: ['p-P095', 'p-P096'] }])
  })

  it('rejecting puts it on cooldown', () => {
    const s = rejectProposal(offered(start(), 'BAN_INTERLOCKED_BLOCKING'), 'p-BAN_INTERLOCKED_BLOCKING')
    expect(s.rules.cooldowns.BAN_INTERLOCKED_BLOCKING).toBe(1893)
    expect(isOfferable(s, T('BAN_INTERLOCKED_BLOCKING'))).toBe(false)
  })

  it("can't undo an adopted proposal within its window, but can go further", () => {
    let s = enactPendingRules(acceptProposal(offered(start(), 'BAN_INTERLOCKED_BLOCKING'), 'p-BAN_INTERLOCKED_BLOCKING'))
    expect(isOfferable(s, T('ALLOW_DOWNFIELD_BLOCKING'))).toBe(false) // back up, within 5 years
    expect(isOfferable(s, T('RESTRICT_CLIPPING'))).toBe(true) // further down
    s = { ...s, clock: { ...s.clock, leagueYear: 1895 } }
    expect(isOfferable(s, T('ALLOW_DOWNFIELD_BLOCKING'))).toBe(true)
  })
})

describe('helmet ceiling', () => {
  it('lets Protective Equipment rise one level per helmet discovery', () => {
    const max = getRule('PROTECTIVE_EQUIPMENT')
    if (max.kind !== 'number') throw new Error('number rule')
    expect(resolveBound(start(), max.max)).toBe(1)
    expect(resolveBound(done(start(), 'HELMET_LEATHER', 'HELMET_PADDING', 'HELMET_HARD'), max.max)).toBe(4)
  })
})

describe('offering through the year', () => {
  it('offers about three a year', () => {
    let total = 0
    for (let seed = 1; seed <= 10; seed++) total += finishYear(start(seed), SUPPORTED).rules.proposals.length
    expect(total / 10).toBeGreaterThan(1.5)
    expect(total / 10).toBeLessThan(4.5)
  })

  it('offers with a news story and a proponent', () => {
    const s = offerProposal(start())
    const p = s.rules.proposals[0]!
    expect(p.proponent).toBeTruthy()
    expect(s.events.news.find((n) => n.id === p.newsId)?.description).toContain(p.voices!.for.name)
    expect(s.events.news.find((n) => n.id === p.newsId)?.headline).toMatch(/Propose/)
  })
})
