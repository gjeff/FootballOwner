import { aiStadiumYear } from '../stadium/yearStep'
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
import { acquisitionFor } from '../acquisition/contracts'
import { closeFreeAgency, openFreeAgency, routineSignings } from '../acquisition/market'
import { closeDraft, openDraft } from '../acquisition/draft'
import { dropStaleTradeOffers, tradeWindow } from '../acquisition/trades'
import { finalCuts } from '../acquisition/cuts'
import { aiDismissals, closeStaffSeason, startStaffYear } from '../staff/yearSteps'
import { closePeopleYear } from '../league/universe/lifecycle'
import { closeScoutingYear, startScoutingYear } from '../scouting/yearSteps'
import { refreshFinancialRules, startLeagueYear as startLeagueFinances } from '../finance/league/yearStart'
import { raiseFailureDecisions } from '../finance/league/edit'
import { dropSettledMediaDecisions, raiseMediaDecisions } from '../finance/decisions'
import { lockFinancialExpectations, startFinancialYear } from '../finance/yearStart'
import { closeFinancialYear } from '../finance/yearEnd'
import { closeLaborYear, refreshSalaryReference, seedFoundingLabor, startLaborYear } from '../labor/yearSteps'
import { giveAwards } from '../season/awards'
import { closeSeason } from '../season/close'
import { adviseRelocation, dropRelocationAdvice } from '../relocation/review'
import { playGameWeek } from '../season/gameWeek'
import { freezePostseason } from '../season/playoffs'
import { openTrainingCamp, runTrainingCamp } from '../season/trainingCamp'
import { considerBids, dropBids } from '../expansion/bids'
import { holdExpansionDraft } from '../expansion/protect'
import { ensureSchedule, scheduleYear } from '../season/schedule'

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
  // (Draft 11) references freeze and the calendar is built; then the year's
  // events (innovations and league events count from here) and technology, which reads them;
  // then the talent pool, rookies drawn at its quality, and every franchise staffed. Rosters are
  // built in Free Agency (Player Acquisition §5): expiring contracts wait for it. Named staff come
  // from shortlists.
  StartOfLeagueYear: {
    enter: [
      startWorldYear,
      (s) => ({ ...s, acquisition: acquisitionFor(s) }), // the year's market state; old release obligations dropped
      buildCalendar,
      startYearEvents,
      discoverAtYearStart, // conditional rule discoveries, judged on the year just finished
      startTechnologyYear,
      startTalentYear,
      (s) => replenishUniverse(s),
      // Interims step back, pay moves, the owner's vacancies get shortlists, AI franchises hire (GM & Coaching §11-§13).
      startStaffYear,
      startScoutingYear, // preliminary reports and the year's scouting, before anyone signs
      // The league before the franchises, so their media offers respect its exclusive deals;
      // labor last, since the salary reference prices off the year's projected revenue.
      startLeagueFinances,
      startFinancialYear,
      aiStadiumYear, // AI venue projects and naming rights, same rules as the owner (Stadium & Facilities §9)
      startLaborYear,
      raiseFailureDecisions, // the owner decides each failed AI franchise's fate before going on
      adviseRelocation, // at most one club that should think about moving (Jeff, Dec 31)
      considerBids, // investors in a city that has been ready for a club for years
      raiseMediaDecisions, // offers that lapse when this phase ends stop advancement once
    ],
    // Once the New Year's decisions are made (franchise failures included), the league is set for
    // the year: rule changes take effect, those made in this phase too (Jeff, Dec 30; nothing
    // before this needs them); then the year's revenue sharing, realignment and the schedule, with the calendar rebuilt to fit it (Schedule
    // Generation §10). The owner's decisions this phase can move projected revenue, so the
    // reference is refreshed after.
    exit: [dropRelocationAdvice, dropBids, enactPendingRules, refreshFinancialRules, scheduleYear, lockFinancialExpectations, refreshSalaryReference, dropSettledMediaDecisions],
  },
  // Retention, then the open market; it pauses for the owner's important choices (Player Acquisition §5).
  // Whatever is left when he moves on runs without him.
  // After the market, a trade window (§7).
  // New clubs choose from the unprotected players first (Jeff, Dec 31).
  FreeAgency: { enter: [holdExpansionDraft, openFreeAgency], exit: [closeFreeAgency, (s) => tradeWindow(s, 'free-agency')] },
  // The Draft (§6): pick by pick in the format's order, pausing for the owner's important
  // selections; then undrafted prospects are free agents and routine signings can follow.
  Draft: { enter: [openDraft], exit: [closeDraft, routineSignings] },
  OffseasonWorkouts: none(),
  // The other clubs plan their camps; the owner sets his; then all are held at once (Jeff, Dec 30).
  TrainingCamp: { enter: [openTrainingCamp], exit: [runTrainingCamp] },
  // The schedule was built at the end of the New Year; ensureSchedule only covers older saves.
  // Before the preseason starts every franchise has at least its regular-season roster (§8).
  // A brand-new league's players start content once its first rosters are complete.
  Preseason: { enter: [fillRosters, seedFoundingLabor, (s) => tradeWindow(s, 'preseason'), ensureSchedule], exit: [] },
  // Final cuts to the exact regular-season composition (the owner weighs in on important ones),
  // then any spot still open is filled. A strike can only begin as the regular season opens,
  // before rosters are set (Labor §15.3).
  RegularSeason: { enter: [ensureSchedule, finalCuts, fillRosters, considerStrike], exit: [] },
  // Trades close for the postseason: open offers lapse.
  // Qualification and seeds freeze when the regular season is over (Schedule Generation §15).
  Playoffs: { enter: [freezePostseason, dropStaleTradeOffers], exit: [] },
  Championship: { enter: [freezePostseason], exit: [] },
  // Year-end order (Draft 11): results and awards, league settlement, financial statistics,
  // credit and franchise failures, retirements, archive.
  // Awards come as the phase opens, so they are there to see before the year is closed (Jeff, Dec 29).
  EndOfLeagueYear: {
    enter: [giveAwards],
    exit: [
      giveAwards, // a save already in this phase; otherwise done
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
