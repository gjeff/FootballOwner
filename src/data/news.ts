import type { Phase } from '@/types/game'

// Events & News tuning (see "Detail - Events & News"). Every number is a first-pass
// placeholder for gameplay balancing (§36.5). Content lives in data/events/*.json.

/** Off-field incidents happen less while players are busy playing (§18.3). Relative, per day. */
export const PHASE_MULTIPLIERS: Record<Phase, number> = {
  StartOfLeagueYear: 1.5,
  FreeAgency: 1.25,
  Draft: 1,
  OffseasonWorkouts: 1.25,
  TrainingCamp: 0.65,
  Preseason: 0.65,
  RegularSeason: 0.25,
  Playoffs: 0.15,
  Championship: 0.1,
  EndOfLeagueYear: 1.5,
}

/** Media exposure: how often incidents become public, and how much they move Fame (§18.7). */
export const EXPOSURE = {
  /** Newspapers alone, before radio. Innovations add their `exposure` as they spread. */
  base: 0.25,
  limits: [0.1, 1.5] as const,
  /** Fame changes scale with exposure to this power, so exposure isn't applied twice at full strength. */
  fameExponent: 0.5,
}

/** Default consequences by target, direction and severity (§19.4, §20.6, §22.5). */
export const DEFAULT_EFFECTS = {
  /** Fame change = sign × (base + perSeverity × severity) × exposure^fameExponent. */
  fame: { base: 2, perSeverity: 0.18 },
  /** Coach ratings: asymmetric, a scandal hurts far more than a good deed helps. */
  coachPositive: { motivationPerSeverity: 0.06 },
  coachNegative: { motivationPerSeverity: 0.2, disciplinePerSeverity: 0.2 },
  /** Franchise casual fans at metro and market level, multiplied by 1 ± this × severity/100. */
  franchiseFans: 0.04,
}

/** Who a story happens to (§20.5). Everyone eligible keeps some chance. */
export const TARGET_WEIGHTS = {
  /** Positive: (floor + character/100) × (1 + fame/fameScale). */
  positive: { floor: 0.4, fameScale: 50 },
  /** Negative: (1.5 - character/100)^2 × (disciplineMax - discipline/100 × disciplineRange). */
  negative: { disciplineMax: 1.3, disciplineRange: 0.6 },
  /** Neutral: 1 + fame/fameScale. */
  neutral: { fameScale: 100 },
}

/** Story selection attempts before an incident is skipped (§17.6). */
export const MAX_SELECTION_ATTEMPTS = 6

/** Presentation (§24). Implementation parameters, not player settings. */
export const NEWS_UI = {
  recentRetention: 50,
  recentInnovations: 10,
  historicalImportanceThreshold: 60,
  /** Random stories at or above this relevance are always published. */
  alwaysDisplayRelevance: 90,
  /** Most routine random stories published per processing run. */
  routinePerRun: 6,
  /** Seconds each headline stands on the ticker before the next. */
  tickerHoldSeconds: 5,
}

/** Random off-field stories below this severity are light ones (NewsItem.light). */
export const LIGHT_SEVERITY = 50

/** Real-life stories on the ticker (Jeff, Dec 15): at most one new one each time the game advances. */
export const REAL_LIFE = {
  /** Most real-life stories waiting on the ticker; a new one replaces the oldest. */
  maxOnTicker: 3,
  /** An unopened ticker story leaves after this many days. */
  days: 14,
  /** With nothing tied to the moment: the chance of a light or undated story; otherwise there is none. */
  undatedShare: 0.5,
  /** Earlier history is told only this many years later (Jeff, Dec 29). */
  anniversaries: [25, 50, 75, 100],
  /** Football is favored, and grim news kept rare. */
  footballWeight: 2,
  grimWeight: 0.3,
}

/** The review after a Game Week or phase. PROVISIONAL numbers. */
export const REVIEW = {
  /** Headlines besides the owner's game. */
  weekHeadlines: 2,
  /** With no game of his own, one more. */
  weekHeadlinesIdle: 3,
  phaseHeadlines: 3,
  /** Most lines under each Around the League heading. */
  groupItems: 10,
  signings: 6,
  draftPicks: 5,
  retirements: 5,
  /** Seasons a player needs for his retirement to be listed. */
  retirementSeasons: 8,
  /** The same storyline (a team's streak, say) waits this many reviews before it runs again. */
  repeatAfter: 2,
}

/** Relevance (§24.3): how much a story matters to the owner. */
export const RELEVANCE = {
  userTeam: 40,
  famePoints: 0.5,
  importance: { Dialog: 100, Alert: 60, Major: 50, Minor: 20, Normal: 0, Invisible: 0 },
}
