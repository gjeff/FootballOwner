import { BLEND, COACHING_EFFECTS, STAND_IN_COACH } from '@/data/staff'
import type { GameState } from '@/types/game'
import type { Coach, CoachAttribute, Position } from '@/types/people'
import { coordinatorOf, headCoachOf, sideFactor, sideOfPosition, type Side } from './staff'

// What the coaching staff contributes (General Management & Coaching §5-§6). Before
// coordinators exist the head coach supplies it all; afterwards his contribution is combined
// with the applicable coordinator's rather than stacked, so the overall size barely changes.
// The specialty tilts the side-specific skills (evaluation, development, tactics); motivation
// and discipline are general.

const SIDED: CoachAttribute[] = ['evaluation', 'development', 'tactician']

/** One coach's effective skill on a side. */
export function effective(c: Coach, attribute: CoachAttribute, side: Side | null): number {
  return c.ratings[attribute] * (SIDED.includes(attribute) ? sideFactor(c.specialty, side) : 1)
}

const coordinatorFor = (s: GameState, teamId: string, side: Side) => coordinatorOf(s, teamId, side === 'offense' ? 'OC' : 'DC')

/**
 * The staff's combined skill for one unit (§6): HC alone, or HC and that unit's coordinator
 * (evaluation about 80/20, everything else about 60/40). With no side (kickers, the team as a
 * whole) the coordinators count together. A job nobody holds is an abstract stand-in.
 */
export function unitSkill(s: GameState, teamId: string, attribute: CoachAttribute, side: Side | null): number {
  const hc = headCoachOf(s, teamId)
  const head = hc ? effective(hc, attribute, side) : STAND_IN_COACH
  const coords = side
    ? [coordinatorFor(s, teamId, side)].filter((c): c is Coach => !!c)
    : (['OC', 'DC'] as const).map((r) => coordinatorOf(s, teamId, r)).filter((c): c is Coach => !!c)
  if (!coords.length) return head
  const share = attribute === 'evaluation' ? BLEND.evaluationHc : BLEND.otherHc
  const coord = coords.reduce((t, c) => t + effective(c, attribute, side), 0) / coords.length
  return share * head + (1 - share) * coord
}

/** The staff's skill as it applies to one player: his primary position's side. */
export const skillForPlayer = (s: GameState, teamId: string, attribute: CoachAttribute, position: Position) =>
  unitSkill(s, teamId, attribute, sideOfPosition(position))

/**
 * Play-selection tendencies (§5.7): the head coach alone before coordinators; afterwards the
 * coordinator has the greater say on his unit, the HC still setting direction. 50 is the era's
 * convention under the rules in force. Nobody in the job: conventional.
 */
export function tendencies(s: GameState, teamId: string): { pass: number; defendPass: number } {
  const hc = headCoachOf(s, teamId)
  const oc = coordinatorOf(s, teamId, 'OC')
  const dc = coordinatorOf(s, teamId, 'DC')
  const mix = (head: number | undefined, coord: number | undefined) =>
    head === undefined ? (coord ?? 50) : coord === undefined ? head : BLEND.tendencyHc * head + (1 - BLEND.tendencyHc) * coord
  return { pass: mix(hc?.passTendency, oc?.passTendency), defendPass: mix(hc?.defenseTendency, dc?.defenseTendency) }
}

/**
 * Player development multiplier (§5.2): the coaches' Development on his side and the Coaching
 * Support Budget are distinct, additive influences, so a strong coach with little support can
 * match an average coach with a lot. Support counts against the league's average budget, so the
 * era's normal spending is neutral. Without a franchise there is no professional coaching.
 */
export function developmentCoaching(s: GameState, teamId: string | null, position: Position, leagueSupport: number): number {
  if (!teamId) return 0.8
  const E = COACHING_EFFECTS
  const dev = skillForPlayer(s, teamId, 'development', position)
  const support = s.franchises.find((f) => f.id === teamId)?.settings.coachingSupportBudget ?? leagueSupport
  return 1 + (E.development * (dev - 50)) / 50 + (E.support * (support - leagueSupport)) / 50
}

/** A year's extra Discipline growth (§5.5) from the staff's Disciplinarian: small; his own Discipline still matters most. */
export const disciplineGrowth = (s: GameState, teamId: string | null, position: Position) =>
  teamId ? (COACHING_EFFECTS.disciplineGrowth * (skillForPlayer(s, teamId, 'disciplinarian', position) - 50)) / 50 : 0
