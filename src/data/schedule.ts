// PROVISIONAL constants for Schedule Generation, Standings & Playoffs (Draft 2; review decisions
// Dec 13, claude/Schedule Generation Review.md). Calibration inputs, tuned through the simulation.

/** Alignment sizes (review §3, §6): the smallest groups a structure may have, and how divisions grow. */
export const ALIGNMENT = {
  minDivisionTeams: 3,
  minConferenceTeams: 4,
  /** Divisions per conference before divisions grow past the 4–6 target (keeps the compass names). */
  maxDivisionsPerGroup: 4,
  /** A further division is added only when a division would otherwise go over this. */
  maxDivisionTeams: 10,
}

/** Conference or Division Focused with Conferences & Divisions: share of games within the conference (soft target). */
export const FOCUSED_CONFERENCE_SHARE = 0.7

/** Opponent choice weights (soft preferences, §5). Meetings dominate: no repeat before everyone is played once. */
export const OPPONENT_WEIGHTS = {
  /** Per earlier meeting this season. */
  meeting: 10,
  /** Played last season. */
  lastSeason: 0.6,
  /** Regional: the farthest pair in the league costs this much more than the nearest. */
  regionalDistance: 4,
  /** Preseason: nearby opponents (travel cost). */
  preseasonDistance: 4,
  /** Random jitter so equal choices vary year to year. */
  jitter: 0.25,
}

/** Week assignment tries per matchup set and week count; at most this many extra weeks. */
export const WEEK_ATTEMPTS = 8
export const MAX_EXTRA_WEEKS = 6
/** Fresh matchup sets drawn before a scheduling bye week is added (§7). */
export const MATCHUP_ATTEMPTS = 12

/** Preferred home/away streak limit (§6), where practical. */
export const MAX_HOME_AWAY_STREAK = 3

/**
 * Consensus championship (review §15): the best record wins outright; among teams tied on it, the
 * leader's point differential per game decides only by at least this share of the league's
 * average points per team per game. Otherwise a popular vote (Total Fans) and a disputed title.
 */
export const CONSENSUS_DECISIVE_SHARE = 0.25

/** Home preseason crowds as a share of a regular-season crowd: games that mean nothing (review §13). */
export const PRESEASON_ATTENDANCE = 0.5
