import type { GameDate, Phase } from './game'

// The League Year's calendar and how the player moves through it (Draft 13 §6-7, Overall
// Design Draft 11 "Annual workflow").

/**
 * How many Game Weeks the year needs, decided at March 1 from the enacted rules and the
 * schedule. The calendar only places weeks; Schedule Generation decides what's played in them
 * (byes, odd team counts, how many games a week).
 */
export interface SeasonShape {
  draftEnabled: boolean
  /** 0 = no preseason; the Preseason phase is skipped. */
  preseasonWeeks: number
  regularSeasonWeeks: number
  /** Playoff rounds before the final. 0 = no playoffs (standings or a title game alone). */
  playoffWeeks: number
  /** False = champion from the standings; the Playoffs and Championship phases are skipped. */
  championshipGame: boolean
}

export interface GameWeek {
  phase: 'Preseason' | 'RegularSeason' | 'Playoffs' | 'Championship'
  /** 1-based within its phase. */
  week: number
  date: GameDate
}

export interface PhaseSpan {
  /** First day of the phase. A skipped phase gets the date it would have started, for ordering. */
  start: GameDate
  skipped: boolean
}

/**
 * The year's calendar, built at March 1 and saved. Saved rather than derived because a strike
 * package can change season rules mid-year; the plan in force stays put unless rebuilt.
 */
export interface YearPlan {
  leagueYear: number
  shape: SeasonShape
  phases: Record<Phase, PhaseSpan>
  /** Next League Year's March 1: where End of League Year ends. */
  end: GameDate
  /** Every Game Week in date order. */
  weeks: GameWeek[]
  /** Days between Game Weeks. 7 unless compressed to fit the season bounds. */
  spacing: { preseason: number; season: number }
}

// ---------------------------------------------------------------------------------------
// Advancement
// ---------------------------------------------------------------------------------------

/**
 * What the player asked for. Every request runs every phase it passes through (background
 * work and results) and stops early whenever a decision needs the owner.
 *  - playWeek / simWeek: one Game Week; playWeek also asks for the drive presentation.
 *  - weeks: several Game Weeks, no animation.
 *  - endOfPhase: to the start of the next phase.
 *  - throughOffseason: combined advancement through the offseason preparation phases, to the
 *    start of the Preseason (or Regular Season when there is none).
 */
export type AdvanceRequest =
  /** `continued`: one of several weeks in a row, whose review keeps what the weeks before it reported. */
  | { kind: 'playWeek'; continued?: boolean }
  | { kind: 'simWeek' }
  | { kind: 'weeks'; count: number }
  | { kind: 'endOfPhase' }
  | { kind: 'throughOffseason' }

export type AdvanceStop =
  /** Got where it was asked to go. */
  | { reason: 'reached' }
  /** One or more decisions need the owner; ids into GameState.decisions. */
  | { reason: 'decision'; decisionIds: string[] }
  /** The owner's franchise failed. */
  | { reason: 'gameOver' }

export interface AdvanceOutcome {
  stop: AdvanceStop
  /** Games completed by a playWeek request, for the drive presentation. Empty otherwise. */
  presentGameIds: string[]
}
