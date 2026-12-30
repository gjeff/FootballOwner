import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import { buildOptions } from '../league/difficulty'
import { advance, closeDecision } from './advance'
import { GAME_WEEK_STEPS, PHASE_HOOKS, type Step } from './hooks'
import type { GameState, PendingDecision } from '@/types/game'
import { createStaffedGame } from '../testSupport'

/** A seed whose preseason cuts are all routine: one his GM and coach disagree on stops an advance, by design. */
const newGame = (): GameState =>
  createStaffedGame(
    { startYear: 1890, cityId: 'canton-oh', teamLocationName: 'Canton', leagueName: 'The League', teamCount: 6, options: buildOptions('normal', getEra(1890)) },
    43,
  )

const decision = (id: string, mandatory: boolean): PendingDecision => ({
  id,
  kind: 'tradeOffer',
  mandatory,
  createdOn: '1890-03-01',
  refs: {},
})

/** Temporarily add a step to a hook list for one test. */
function withStep<T>(list: Step[], step: Step, run: () => T): T {
  list.push(step)
  try {
    return run()
  } finally {
    list.splice(list.indexOf(step), 1)
  }
}

/**
 * Advance, acknowledging optional decisions (a catastrophic injury stops auto-advance by design;
 * whether one happens depends on the engine's draws), until the request stops for another reason.
 */
function advancePast(s: GameState, request: Parameters<typeof advance>[1]): GameState {
  for (let i = 0; i < 20; i++) {
    const { state, outcome } = advance(s, request)
    if (outcome.stop.reason !== 'decision' || state.decisions.some((d) => d.mandatory)) return state
    s = { ...state, decisions: [] }
  }
  return s
}

describe('new game', () => {
  it('starts on March 1 of the start year with a calendar', () => {
    const s = newGame()
    expect(s.clock).toEqual({ leagueYear: 1890, date: '1890-03-01', phase: 'StartOfLeagueYear', gameWeek: null })
    expect(s.yearPlan?.leagueYear).toBe(1890)
    expect(s.franchises).toHaveLength(6)
    expect(s.franchises.find((f) => f.id === s.userFranchiseId)?.cityId).toBe('canton-oh')
    expect(new Set(s.franchises.map((f) => f.id)).size).toBe(6)
  })

  it('keeps AI allocations at 100', () => {
    for (const f of newGame().franchises) {
      const a = f.settings.allocation
      expect(a.offense + a.defense + a.specialTeams).toBe(100)
    }
  })
})

describe('advance', () => {
  it('moves one phase at a time, skipping phases not in use and passing through those with nothing to see yet', () => {
    let s = newGame()
    const phases: string[] = []
    for (let i = 0; i < 3; i++) {
      s = advance(s, { kind: 'endOfPhase' }).state
      phases.push(s.clock.phase)
    }
    // 1890: no draft, no preseason.
    expect(phases).toEqual(['FreeAgency', 'TrainingCamp', 'RegularSeason'])
    expect(s.clock.date).toBe('1890-09-01')
    expect(s.clock.gameWeek).toBe(1)
  })

  it('advances through the offseason to the first season phase', () => {
    // An incoming trade offer may stop it on the way (optional, acknowledged here).
    const state = advancePast(newGame(), { kind: 'throughOffseason' })
    expect(state.decisions.filter((d) => d.mandatory)).toEqual([])
    expect(state.clock.phase).toBe('RegularSeason')
  })

  it('plays Game Weeks one at a time, running the week steps on each week date', () => {
    let s = advance(newGame(), { kind: 'throughOffseason' }).state
    const seen: string[] = []
    s = withStep(GAME_WEEK_STEPS, (x) => (seen.push(x.clock.date), x), () => advance(s, { kind: 'simWeek' }).state)
    expect(seen).toEqual(['1890-09-01'])
    expect(s.clock.gameWeek).toBe(2)
    s = advancePast(s, { kind: 'weeks', count: 10 })
    // Six weeks in 1890, then it stops at End of League Year rather than rolling the year.
    expect(s.clock.phase).toBe('EndOfLeagueYear')
    expect(s.clock.leagueYear).toBe(1890)
  })

  it('rolls into the next League Year from End of League Year', () => {
    let s = advancePast(newGame(), { kind: 'throughOffseason' })
    s = advancePast(s, { kind: 'endOfPhase' }) // plays the remaining weeks, then moves on
    expect(s.clock.phase).toBe('EndOfLeagueYear')
    s = advance(s, { kind: 'endOfPhase' }).state
    expect(s.clock).toMatchObject({ leagueYear: 1891, phase: 'StartOfLeagueYear', date: '1891-03-01' })
    expect(s.yearPlan?.leagueYear).toBe(1891)
  })

  it('stops for new decisions and refuses to move past a mandatory one', () => {
    const s = newGame()
    const raise: Step = (x) => (x.clock.phase === 'OffseasonWorkouts' ? { ...x, decisions: [...x.decisions, decision('d1', true)] } : x)
    const stopped = withStep(PHASE_HOOKS.OffseasonWorkouts.enter, raise, () => advance(s, { kind: 'throughOffseason' }))
    // An optional incoming trade offer from Free Agency may stop alongside it.
    expect(stopped.outcome.stop.reason).toBe('decision')
    expect((stopped.outcome.stop as { decisionIds: string[] }).decisionIds).toContain('d1')
    expect(stopped.state.clock.phase).toBe('OffseasonWorkouts')

    const blocked = advance(stopped.state, { kind: 'endOfPhase' })
    expect(blocked.state).toBe(stopped.state)
    expect(blocked.outcome.stop.reason).toBe('decision')

    const resolved = advance(closeDecision(stopped.state, 'd1'), { kind: 'endOfPhase' })
    expect(resolved.state.clock.phase).toBe('TrainingCamp')
  })

  it('lets the owner advance past optional decisions that already exist', () => {
    const s = { ...newGame(), decisions: [decision('o1', false)] }
    const { state, outcome } = advance(s, { kind: 'endOfPhase' })
    expect(outcome.stop.reason).toBe('reached')
    expect(state.clock.phase).toBe('FreeAgency')
    expect(state.decisions).toHaveLength(1)
  })

  it('stops on game over', () => {
    const s = newGame()
    const fail: Step = (x) => ({ ...x, gameOver: { leagueYear: x.clock.leagueYear, reason: 'bankruptcy' } })
    const { outcome } = withStep(PHASE_HOOKS.FreeAgency.enter, fail, () => advance(s, { kind: 'throughOffseason' }))
    expect(outcome.stop).toEqual({ reason: 'gameOver' })
  })
})
