import type { GameState, Phase } from '@/types/game'
import { buildYearPlan } from '../calendar/plan'
import { seasonShape } from '../calendar/shape'
import { competitionRules } from '../rules/competition'
import { enactPendingRules } from '../rules/edit'
import { discoverAtYearEnd, discoverAtYearStart } from '../rules/discovery'
import { offerRuleProposals } from '../rules/proposals'
import { considerStrike, strikeWeek } from '../labor/strikes'
import { offerSuggestions } from '../owner/suggestions'
import { startWorldYear } from '../world/yearStart'
import { endPhaseEvents, startYearEvents } from '../events/engine'
import { startTechnologyYear } from '../technology/yearStart'
import { startTalentYear } from '../talent/background'
import { replenishUniverse } from '../league/universe/replenish'
import { fillRosters } from '../league/universe/acquisition'
import { aiDismissals, closeStaffSeason, startStaffYear } from '../staff/yearSteps'
import { closePeopleYear } from '../league/universe/lifecycle'
import { closeScoutingYear, startScoutingYear } from '../scouting/yearSteps'
import { startLeagueYear as startLeagueFinances } from '../finance/league/yearStart'
import { raiseFailureDecisions } from '../finance/league/edit'
import { dropSettledMediaDecisions, raiseMediaDecisions } from '../finance/decisions'
import { lockFinancialExpectations, startFinancialYear } from '../finance/yearStart'
import { closeFinancialYear } from '../finance/yearEnd'
import { closeLaborYear, refreshSalaryReference, startLaborYear } from '../labor/yearSteps'
import { closeSeason } from '../season/close'
import { playGameWeek } from '../season/gameWeek'
import { ensureSchedule } from '../season/schedule'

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

/** March 1: build the year's calendar from the competition rules in force. */
const buildCalendar: Step = (s) => ({
  ...s,
  yearPlan: buildYearPlan(s.clock.leagueYear, seasonShape(competitionRules(s))),
})

const none = (): PhaseHooks => ({ enter: [], exit: [] })

export const PHASE_HOOKS: Record<Phase, PhaseHooks> = {
  // March 1 order: the world rolls forward first (economy, population, popularity); then
  // (Draft 11) references freeze, pending rules apply and the calendar is built; then the year's
  // events (innovations and league events count from here) and technology, which reads them;
  // then the talent pool, rookies drawn at its quality, and every franchise staffed and filled.
  // STAND-IN: roster filling is the first draft's automatic stub until the personnel decisions
  // (three firm alternatives) are built. Named staff come from shortlists.
  StartOfLeagueYear: {
    enter: [
      startWorldYear,
      // March 1: pending rule changes take effect before the calendar, rosters and finances read them.
      enactPendingRules,
      buildCalendar,
      startYearEvents,
      discoverAtYearStart, // conditional rule discoveries, judged on the year just finished
      startTechnologyYear,
      startTalentYear,
      (s) => replenishUniverse(s),
      // Interims step back, pay moves, the owner's vacancies get shortlists, AI franchises hire (GM & Coaching §11-§13).
      startStaffYear,
      startScoutingYear, // preliminary reports and the year's scouting, before anyone signs
      (s) => fillRosters(s, { upgrade: true }),
      // The league before the franchises, so their media offers respect its exclusive deals;
      // labor last, since the salary reference prices off the year's projected revenue.
      startLeagueFinances,
      startFinancialYear,
      startLaborYear,
      raiseFailureDecisions, // the owner decides each failed AI franchise's fate before going on
      raiseMediaDecisions, // offers that lapse when this phase ends stop advancement once
    ],
    // The owner's decisions this phase can move projected revenue, so the reference is refreshed.
    exit: [lockFinancialExpectations, refreshSalaryReference, dropSettledMediaDecisions],
  },
  FreeAgency: none(),
  Draft: none(),
  OffseasonWorkouts: none(),
  TrainingCamp: none(),
  // The provisional schedule is built when the first season phase begins (teams are settled by then).
  Preseason: { enter: [ensureSchedule], exit: [] },
  // A strike can only begin as the regular season opens, before rosters are set (Labor §15.3).
  RegularSeason: { enter: [ensureSchedule, considerStrike], exit: [] },
  Playoffs: none(),
  Championship: none(),
  // Year-end order (Draft 11): results and awards, league settlement, financial statistics,
  // credit and franchise failures, retirements, archive.
  EndOfLeagueYear: {
    enter: [],
    exit: [
      closeSeason, // standings, champion and the season's statistics into history
      closeStaffSeason, // the season onto each named employee's career; Industry Consensus revised (GM & Coaching §7)
      aiDismissals, // AI owners judge their staff; severance lands in this year's books
      discoverAtYearEnd, // a tie at the top can make a championship game thinkable
      closeFinancialYear, // before retirements, so the year is paid against the roster that played it
      closeLaborYear, // players react to the season they were paid for; needs the closed books
      closeScoutingYear, // what the season showed, before development changes the players unseen
      closePeopleYear, // development, aging, retirement and unsigned players leaving (Talent Pool §26.1)
    ],
  },
}

/** After every phase's own results: events and news over the time the phase covered. */
// Rule proposals arrive through the year, about three in all; they never stop advancement.
export const AFTER_EVERY_PHASE: Step[] = [endPhaseEvents, offerRuleProposals, offerSuggestions]

/** Runs for each Game Week after the clock moves to it: the strike first, then preparation, the week's games and their results (Simulation Engine §14). */
export const GAME_WEEK_STEPS: Step[] = [strikeWeek, playGameWeek]

export const runSteps = (state: GameState, steps: readonly Step[]) => steps.reduce((s, step) => step(s), state)
