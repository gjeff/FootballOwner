import { BASELINE_COLUMNS, type GameplayBaselines } from '@/data/gameplayBaselines'
import { hasRule, numberRule, optionRule, ruleValue, type RulesView } from '@/engine/rules/rules'
import { KICK_SETBACK } from '@/data/sim'
import type { SimRules } from './types'

// The rule snapshot one game plays under (§1: active rules determine legal football, not the
// calendar year). Read once, immutable for the game.

const option = <T extends string>(s: RulesView, id: string, map: Record<string, T>, fallback: T): T => map[optionRule(s, id, '')] ?? fallback

/**
 * Where the defense starts after a missed (not blocked) field goal, as yards from its own goal,
 * for a kick from `los` yards short of that goal (MISSED_FG_POSSESSION): its touchback spot, or the
 * line of scrimmage / spot of the kick when that is farther from its goal. Under the Touchback rule
 * a kick that falls short (`short`) is fielded where it lands instead.
 */
export function missedFieldGoalSpot(
  r: Pick<SimRules, 'missedFieldGoal' | 'touchbackLocation'>,
  los: number,
  short: { carry: number; returnYards: number } | null = null,
): number {
  // Touchback rule (before 1974): a miss into the end zone is a touchback; one that falls short is a
  // live kick, fielded where it lands (punt-style average return). `carry` is measured from the kick spot.
  if (r.missedFieldGoal === 'touchback') {
    if (!short) return r.touchbackLocation
    const lands = los + KICK_SETBACK - short.carry
    return lands <= 0 ? r.touchbackLocation : Math.max(1, Math.round(lands + short.returnYards))
  }
  return Math.max(r.touchbackLocation, los + (r.missedFieldGoal === 'spotOfKick' ? KICK_SETBACK : 0))
}

export function simRules(s: RulesView): SimRules {
  const n = (id: string, fallback: number) => numberRule(s, id, fallback)
  const nullable = (id: string) => {
    const v = ruleValue(s, id)
    return typeof v === 'number' ? v : null
  }
  const touchback = n('TOUCHBACK_LOCATION', 25)
  return {
    fieldLength: n('FIELD_LENGTH', 110),
    fieldWidth: n('FIELD_WIDTH', 53.333),
    endZoneDepth: n('END_ZONE_DEPTH', 0),
    gameMinutes: n('GAME_DURATION', 90),
    periods: Number(optionRule(s, 'PERIOD_STRUCTURE', '2')) as 2 | 3 | 4,
    overtime: option(s, 'OVERTIME_FORMAT', { 'Sudden Death': 'suddenDeath', 'Fixed Period': 'fixedPeriod', 'Equal Possession': 'equalPossession' }, 'none'),
    overtimeMinutes: nullable('OVERTIME_DURATION') ?? 15,
    downs: n('DOWNS_PER_SERIES', 3),
    firstDownDistance: n('FIRST_DOWN_DISTANCE', 5),
    forwardPass: ruleValue(s, 'FORWARD_PASS_ALLOWED') === true,
    passingFreedom: n('PASSING_FREEDOM', 1),
    blockingFreedom: n('BLOCKING_FREEDOM', 8),
    contactSafety: n('CONTACT_SAFETY', 1),
    protectiveEquipment: n('PROTECTIVE_EQUIPMENT', 1),
    inGameCoaching: n('IN_GAME_COACHING_INFLUENCE', 1),
    hashMarkWidth: n('HASH_MARK_WIDTH', 100) / 100,
    points: {
      touchdown: n('TOUCHDOWN_POINTS', 4),
      fieldGoal: n('FIELD_GOAL_POINTS', 5),
      safety: n('SAFETY_POINTS', 2),
      kickConversion: n('KICK_CONVERSION_POINTS', 2),
      playConversion: n('PLAY_CONVERSION', 0),
    },
    fieldGoalBonusDistance: nullable('FIELD_GOAL_DISTANCE_BONUS'),
    kickConversionDistance: nullable('KICK_CONVERSION_DISTANCE'),
    playConversionDistance: n('PLAY_CONVERSION_DISTANCE', 2),
    goalpostWidthFeet: n('GOALPOST_WIDTH', 18.5),
    goalpostAtEndLine: optionRule(s, 'GOALPOST_LOCATION', 'Goal Line') === 'End Line',
    kickoffLocation: n('KICKOFF_LOCATION', 55),
    touchbackLocation: touchback,
    kickoffTouchbackLocation: nullable('KICKOFF_TOUCHBACK_LOCATION') ?? touchback,
    kickoffFormat: option(s, 'KICKOFF_FORMAT', { 'Rugby Style': 'rugby', Traditional: 'traditional', Protected: 'protected', 'No Kickoff': 'none' }, 'rugby'),
    missedFieldGoal: option(s, 'MISSED_FG_POSSESSION', { Touchback: 'touchback', 'Line of Scrimmage': 'lineOfScrimmage', 'Spot of Kick': 'spotOfKick' }, 'touchback'),
    puntFormat: option(s, 'PUNT_FORMAT', { 'Onside Recovery Permitted': 'onside', Traditional: 'traditional', Prohibited: 'prohibited' }, 'onside'),
    returnProtection: n('RETURN_PROTECTION', 4),
    possessionRecovery: hasRule(s, 'POSSESSION_RECOVERY_FORMAT')
      ? option(s, 'POSSESSION_RECOVERY_FORMAT', { None: 'none', 'Onside Kick': 'onside', 'Scrimmage Attempt': 'scrimmage', Both: 'both' }, 'none')
      : 'none',
    officials: n('OFFICIAL_COUNT', 2),
    replay: option(s, 'REPLAY_SYSTEM', { 'Official Review': 'officialReview', 'Coach Challenges': 'coachChallenges' }, 'none'),
    substitution: option(s, 'SUBSTITUTION_RULE', { 'No Re-entry': 'noReentry', 'Limited Re-entry': 'limitedReentry', Restricted: 'restricted', Unlimited: 'unlimited' }, 'noReentry'),
    playersOnField: n('PLAYERS_ON_FIELD', 11),
    penaltySeverity: n('PENALTY_SEVERITY', 9),
    clockStoppage: option(s, 'CLOCK_STOPPAGE_RULES', { Continuous: 'continuous', 'Limited Stoppages': 'limited', Traditional: 'traditional', 'Extended Stoppages': 'extended', 'Stop After Every Play': 'everyPlay' }, 'continuous'),
    playClock: nullable('PLAY_CLOCK_DURATION'),
    timeoutsPerHalf: n('TEAM_TIMEOUTS', 0),
    halftimeMinutes: n('HALFTIME_DURATION', 10),
    commercialBreaks: hasRule(s, 'COMMERCIAL_BREAKS') ? n('COMMERCIAL_BREAKS', 1) : 1,
  }
}

/**
 * Effective Gameplay Baselines. STAND-IN: the latest catalog column at or before the league's start
 * year (1890, 1920, 1966, 1983 or 2026) until the innovation and rule-effect mappings (Master Gameplay Baselines Rule Effects /
 * Innovation Effects tabs) are implemented with the Gameplay Baselines port. Rule geometry
 * (field, downs, kickoff format) already reaches the engine directly through simRules.
 */
export function simBaselines(startYear = 1890): GameplayBaselines {
  let column = BASELINE_COLUMNS[0]![1]
  for (const [year, b] of BASELINE_COLUMNS) if (year <= startYear) column = b
  return { ...column, INJURY_SEVERITY: [...column.INJURY_SEVERITY] }
}
