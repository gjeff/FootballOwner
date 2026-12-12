import type { GameResult as SimGameResult, StatLine, TeamTotals } from '@/engine/sim/types'
import type { GameDate } from './people'

// The season being played and what is kept from it (Football Simulation Engine §12, §14, §15).
// Retention: plays, drives and highlights for the current Game Week only; per-game player and
// team lines for the current season, kept through the following offseason (`lastSeason`) and
// dropped when the next regular season begins; final scores, season totals, records and annual
// summaries permanently.

export type SeasonPart = 'pre' | 'regular' | 'post'

/** One scheduled game. Provisional schedule generator until the Schedule Generation design. */
export interface ScheduledGame {
  id: string
  phase: 'Preseason' | 'RegularSeason' | 'Playoffs' | 'Championship'
  /** 1-based Game Week within its phase. */
  week: number
  date: GameDate
  homeId: string
  awayId: string
  /** Neutral-site championship (Rules §9): no home team advantage, generated anew each year. */
  neutral: boolean
  /** Elimination games must produce a winner (§10). */
  elimination: boolean
  played: boolean
}

/** What is kept of one played game for the season: the box score, not the plays. */
export interface GameBox {
  attendance: number
  /** Ticket price at the time of the game (nominal). */
  price: number
  score: [number, number]
  overtime: boolean
  teams: [TeamTotals, TeamTotals]
  players: Record<string, StatLine>
}

/** Compact team totals kept permanently (§12), also the live standings. */
export interface TeamSeasonTotals {
  games: number
  wins: number
  losses: number
  ties: number
  pointsFor: number
  pointsAgainst: number
  rushAtt: number
  rushYds: number
  passAtt: number
  passYds: number
  rushYdsAllowed: number
  passYdsAllowed: number
  giveaways: number
  takeaways: number
  penalties: number
  penaltyYds: number
}

/** League annual raw accumulators (§12): scoring, mix, efficiency, security, pace, officiating, safety, kicking, margins. */
export interface LeagueSeasonTotals {
  games: number
  points: number
  touchdowns: number
  plays: number
  rushAtt: number
  rushYds: number
  passAtt: number
  passComp: number
  passYds: number
  firstDowns: number
  fumbles: number
  giveaways: number
  penalties: number
  penaltyYds: number
  punts: number
  fga: number
  fgm: number
  drives: number
  elapsedSeconds: number
  liveSeconds: number
  badCalls: number
  injuries: number
  seriousInjuries: number
  careerEndingRisk: number
  catastrophic: number
  ties: number
  shutouts: number
  marginTotal: number
  leadChanges: number
  attendance: number
}

export interface PlayerSeasonLine {
  teamId: string
  pre: StatLine
  regular: StatLine
  post: StatLine
}

export interface SeasonState {
  year: number
  games: ScheduledGame[]
  /** Box scores of played games, by game id. */
  box: Record<string, GameBox>
  /** Season totals by player (last team he played for). */
  players: Record<string, PlayerSeasonLine>
  /** Regular-season standings and team totals. */
  standings: Record<string, TeamSeasonTotals>
  league: LeagueSeasonTotals
  /** Full engine results of the latest Game Week: plays, drives, highlights (§15). Committed before any animation. */
  lastWeek: { key: string; results: SimGameResult[] } | null
  /** Date recovery and practice were last brought up to (elapsed-day processing). */
  lastProcessed: GameDate | null
  champion: string | null
  /**
   * Player pay earned so far, by franchise (nominal): each regular-season Game Week pays every
   * contracted player 1/weeks of his salary, except while unavailable without a guarantee
   * (Jeff, Dec 11). Striking players are handled by the strike's withheld pay as before.
   */
  payroll: Record<string, number>
  /** Regular-season weeks paid so far. */
  paidWeeks: number
}

/** Permanent statistics history (§12): player seasons from the first game, kept even after a player is gone. */
export interface StatsHistory {
  players: Record<string, { year: number; teamId: string; regular: StatLine; post: StatLine }[]>
  league: (LeagueSeasonTotals & { year: number })[]
}
