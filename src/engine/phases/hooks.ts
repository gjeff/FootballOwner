import { INITIAL_COMPETITION } from '@/data/competition'
import type { GameState, Phase } from '@/types/game'
import { buildYearPlan } from '../calendar/plan'
import { seasonShape } from '../calendar/shape'
import { startWorldYear } from '../world/yearStart'

// What runs when (Overall Design §6 phase architecture): a phase's background work on entry,
// its results on exit, and the work of each Game Week. Steps are pure: state in, state out.
// Each subsystem adds its steps here as it's ported; the order inside a list is the order
// they run, so year-end and March 1 ordering lives in one place.

export type Step = (state: GameState) => GameState

export interface PhaseHooks {
  /** Background activities, before the player sees the phase. */
  enter: Step[]
  /** Results, when the phase is left. */
  exit: Step[]
}

/** March 1: build the year's calendar. STAND-IN rules until rules state (step 6). */
const buildCalendar: Step = (s) => ({
  ...s,
  yearPlan: buildYearPlan(s.clock.leagueYear, seasonShape(INITIAL_COMPETITION)),
})

const none = (): PhaseHooks => ({ enter: [], exit: [] })

export const PHASE_HOOKS: Record<Phase, PhaseHooks> = {
  // March 1 order: the world rolls forward first (economy, population, popularity), then
  // (Draft 11) references freeze, pending rules apply, and the calendar is built.
  StartOfLeagueYear: { enter: [startWorldYear, buildCalendar], exit: [] },
  FreeAgency: none(),
  Draft: none(),
  OffseasonWorkouts: none(),
  TrainingCamp: none(),
  Preseason: none(),
  RegularSeason: none(),
  Playoffs: none(),
  Championship: none(),
  // Year-end order (Draft 11): results and awards, league settlement, financial statistics,
  // credit and franchise failures, retirements, archive.
  EndOfLeagueYear: none(),
}

/** Runs for each Game Week after the clock moves to it: games, injuries, recovery, ... */
export const GAME_WEEK_STEPS: Step[] = []

export const runSteps = (state: GameState, steps: readonly Step[]) => steps.reduce((s, step) => step(s), state)
