import { OFFSEASON_STARTS, UNBUILT_PHASES } from '@/data/calendar'
import type { AdvanceOutcome, AdvanceRequest } from '@/types/calendar'
import type { GameState, Phase } from '@/types/game'
import { isoDate } from '../calendar/dates'
import { nextPhase, weeksIn } from '../calendar/plan'
import { tellRealLife, startTickerClock } from '../news/realLife'
import { withReview } from '../news/review'
import { AFTER_EVERY_PHASE, GAME_WEEK_STEPS, PHASE_HOOKS, runSteps } from './hooks'

// Moving through the League Year (Draft 13 §6-7). The engine advances one unit at a time: a
// Game Week, or a phase change. Every unit runs its steps, so combined advancement still
// executes every phase. Advancement stops whenever new decisions appear, and won't start while
// a mandatory one is open.

const OFFSEASON: readonly Phase[] = ['StartOfLeagueYear', 'FreeAgency', 'Draft', 'OffseasonWorkouts', 'TrainingCamp']
/** Safety net against a bug looping forever. A whole year is far fewer units than this. */
const MAX_UNITS = 2000

function plan(s: GameState) {
  if (!s.yearPlan) throw new Error('No calendar for the current League Year.')
  return s.yearPlan
}

/** March 1 of a League Year: the clock moves, then the phase's background work builds the calendar. */
export function startLeagueYear(s: GameState, leagueYear: number): GameState {
  const moved: GameState = {
    ...s,
    yearPlan: null,
    clock: { leagueYear, date: isoDate(leagueYear, OFFSEASON_STARTS.StartOfLeagueYear), phase: 'StartOfLeagueYear', gameWeek: null },
  }
  return runSteps(moved, PHASE_HOOKS.StartOfLeagueYear.enter)
}

function enterPhase(s: GameState, phase: Phase): GameState {
  const p = plan(s)
  const moved: GameState = {
    ...s,
    clock: { ...s.clock, phase, date: p.phases[phase].start, gameWeek: weeksIn(p, phase).length ? 1 : null },
  }
  return runSteps(moved, PHASE_HOOKS[phase].enter)
}

/** One unit: the next Game Week of this phase if any is left, otherwise the next phase. */
function step(s: GameState): { state: GameState; playedWeek: boolean } {
  const { phase, gameWeek, leagueYear } = s.clock
  if (gameWeek !== null) {
    const weeks = weeksIn(plan(s), phase)
    const week = weeks[gameWeek - 1]!
    const moved: GameState = { ...s, clock: { ...s.clock, date: week.date } }
    const played = runSteps(moved, GAME_WEEK_STEPS)
    const next = gameWeek < weeks.length ? gameWeek + 1 : null
    return { state: { ...played, clock: { ...played.clock, gameWeek: next } }, playedWeek: true }
  }
  const results = runSteps(s, PHASE_HOOKS[phase].exit)
  // The results can end the game (bankruptcy). Stay put; there is no next phase.
  if (results.gameOver) return { state: results, playedWeek: false }
  const closed = runSteps(results, AFTER_EVERY_PHASE)
  const after = nextPhase(plan(closed), phase)
  const state = after ? enterPhase(closed, after) : startLeagueYear(closed, leagueYear + 1)
  return { state, playedWeek: false }
}

/** Where combined offseason advancement ends: the first season phase in use. */
function offseasonTarget(s: GameState): Phase {
  return plan(s).phases.Preseason.skipped ? 'RegularSeason' : 'Preseason'
}

/**
 * Advance as asked, then report it: the review of what happened (headlines, league moves) and
 * the ticker's outside news. Reporting only reads the game, and uses none of its random numbers.
 */
export function advance(start: GameState, request: AdvanceRequest): { state: GameState; outcome: AdvanceOutcome } {
  const r = run(start, request)
  const moved = r.state.clock !== start.clock && (r.state.clock.date !== start.clock.date || r.state.clock.phase !== start.clock.phase || r.state.clock.gameWeek !== start.clock.gameWeek)
  if (!moved || r.state.gameOver) return r
  return { ...r, state: tellRealLife(startTickerClock(withReview(start, r.state, request.kind === 'playWeek' && !!request.continued)), start.clock.date) }
}

function run(start: GameState, request: AdvanceRequest): { state: GameState; outcome: AdvanceOutcome } {
  const result = (state: GameState, stop: AdvanceOutcome['stop']) => ({ state, outcome: { stop, presentGameIds: [] } })

  if (start.gameOver) return result(start, { reason: 'gameOver' })
  const blocking = start.decisions.filter((d) => d.mandatory)
  if (blocking.length) return result(start, { reason: 'decision', decisionIds: blocking.map((d) => d.id) })

  const known = new Set(start.decisions.map((d) => d.id))
  const fromPhase = start.clock.phase
  const fromYear = start.clock.leagueYear
  // Requests that don't apply where the clock is fall back to moving to the next phase.
  const isWeekRequest = request.kind === 'playWeek' || request.kind === 'simWeek' || request.kind === 'weeks'
  const kind =
    (request.kind === 'throughOffseason' && !OFFSEASON.includes(fromPhase)) || (isWeekRequest && fromPhase === 'EndOfLeagueYear')
      ? 'endOfPhase'
      : request.kind
  const target = kind === 'throughOffseason' ? offseasonTarget(start) : null
  const weeksWanted = kind === 'weeks' && request.kind === 'weeks' ? Math.max(1, request.count) : 1

  let state = start
  let weeksPlayed = 0
  for (let i = 0; i < MAX_UNITS; i++) {
    const r = step(state)
    state = r.state
    if (r.playedWeek) weeksPlayed++

    if (state.gameOver) return result(state, { reason: 'gameOver' })
    const fresh = state.decisions.filter((d) => !known.has(d.id))
    if (fresh.length) return result(state, { reason: 'decision', decisionIds: fresh.map((d) => d.id) })

    const changedPhase = state.clock.phase !== fromPhase || state.clock.leagueYear !== fromYear
    switch (kind) {
      case 'playWeek':
      case 'simWeek':
      case 'weeks':
        // Week requests never run past the season into the next League Year's work.
        if (weeksPlayed >= weeksWanted || state.clock.phase === 'EndOfLeagueYear') return result(state, { reason: 'reached' })
        break
      case 'endOfPhase':
        if (changedPhase && !UNBUILT_PHASES.includes(state.clock.phase)) return result(state, { reason: 'reached' })
        break
      case 'throughOffseason':
        if (state.clock.phase === target) return result(state, { reason: 'reached' })
        break
    }
  }
  throw new Error('Advancement did not reach its target.')
}

/** The owner resolved or dismissed a decision. Kind-specific effects are applied by the caller first. */
export function closeDecision(s: GameState, id: string): GameState {
  return { ...s, decisions: s.decisions.filter((d) => d.id !== id) }
}
