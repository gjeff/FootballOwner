import { SCOUTING, SCOUTING_TECH } from '@/data/scouting'
import { GM_EFFECTS } from '@/data/staff'
import type { GameState } from '@/types/game'
import type { Player, Position } from '@/types/people'
import type { OrganizationView, Perception, ScoutingState } from '@/types/scouting'
import { isAvailable, today } from '../league/availability'
import { expectedFade } from '../league/universe/development'
import { ageThresholds } from '../talent/thresholds'
import { actualPassRun, currentFirstLook, deciderOf, deepen, refreshExternalGm, organizationalValue, passWeight, perceivedCapability, outsideEvidence, pruneViews, rosterValues, seasonEvidence, viewFor } from './perception'

// The scouting year (Player Attributes & Perceptions §5, Detailed Screens Draft 13 §4). At the
// Start of League Year every franchise's abstract scouting department gets capacity from the
// Team Settings budget (no separate cash, no scout employees, no owner assignments), gives every
// available player a preliminary report, then spends the rest automatically by priority.

const budget = (s: GameState, teamId: string) => s.franchises.find((f) => f.id === teamId)?.settings.scoutingBudget ?? 0

export function capacityFor(s: GameState, teamId: string): number {
  const tech = s.events.completed.SCOUT_DATABASE ? SCOUTING_TECH.SCOUT_DATABASE.capacity : 1
  // The GM's Scouting Operations stretch the same budget further (General Management & Coaching §4.2).
  const gm = s.gms.find((g) => g.teamId === teamId)
  const operations = gm ? 1 + (GM_EFFECTS.scoutingOperations * gm.ratings.scoutingOperations) / 100 : 1
  return Math.round((SCOUTING.capacity.base + SCOUTING.capacity.range * Math.sqrt(budget(s, teamId) / 100)) * tech * operations)
}

/** Players a franchise has reason to know about now: its own roster and everyone available to sign. */
const known = (s: GameState, teamId: string) => s.players.filter((p) => p.teamId === teamId || !p.teamId)

/**
 * Spend capacity on deeper looks (§5): priority from the preliminary picture (perceived
 * capability under the franchise's priorities), roster need at the position and how uncertain
 * the report still is. Never hidden true ability. Keeps a reserve for surprises.
 */
function allocate(s: GameState, teamId: string, views: Record<string, OrganizationView>, total: number, only?: Player[], spend?: number) {
  const pw = passWeight(s, teamId)
  const at = today(s)
  const who = deciderOf(s, teamId)
  const weakest = new Map<Position, number>()
  for (const position of Object.keys(s.league.universe.roster) as Position[]) {
    const mine = s.players.filter((p) => p.teamId === teamId && p.position === position)
    const vals = rosterValues(s, teamId, mine, views, who).map((x) => x.value)
    weakest.set(position, vals.length >= (s.league.universe.roster[position] ?? 0) ? Math.min(...vals) : -Infinity)
  }
  const candidates = only ?? s.players.filter((p) => !p.teamId && isAvailable(p, at))
  const limit = spend ?? total * (1 - SCOUTING.reserve)
  let used = 0
  for (let guard = 0; guard < 500; guard++) {
    let best: Player | null = null
    let bestPriority = -Infinity
    let bestCost = 0
    for (const p of candidates) {
      const v = views[p.id]!.scout!
      if (v.level >= SCOUTING.levelCost.length - 1) continue
      const cost = SCOUTING.levelCost[v.level + 1]! - SCOUTING.levelCost[v.level]!
      if (used + cost > limit) continue
      const seen = perceivedCapability(v, pw)
      const need = seen > (weakest.get(p.position) ?? -Infinity) ? 5 : 0
      const priority = seen + need + (100 - v.certainty) * 0.08 - cost
      if (priority > bestPriority) [best, bestPriority, bestCost] = [p, priority, cost]
    }
    if (!best) break
    const v = views[best.id]!
    // The GM reads the deeper report (General Management & Coaching §4.1).
    views[best.id] = refreshExternalGm(s, teamId, best, { ...v, scout: deepen(s, teamId, best, v.scout!) })
    used += bestCost
  }
  return used
}

/**
 * Spend up to `spend` capacity on deeper looks at just these players (the pre-Draft focus on
 * prospects, Player Acquisition §6), by the same priorities. Returns the capacity used.
 */
export const allocateScouting = (s: GameState, teamId: string, views: Record<string, OrganizationView>, spend: number, players: Player[]) =>
  allocate(s, teamId, views, spend, players, spend)

export function startScoutingYear(s: GameState): GameState {
  // Freeze the year's first-look inputs first, so every first look this year, made now or
  // regenerated later, comes out the same.
  const capacity: ScoutingState['capacity'] = {}
  for (const f of s.franchises) capacity[f.id] = { year: s.clock.leagueYear, total: capacityFor(s, f.id), used: 0, look: currentFirstLook(s, f.id) }
  const frozen: GameState = { ...s, scouting: { views: pruneViews(s, s.scouting.views), capacity } }
  const views = { ...frozen.scouting.views }
  for (const f of s.franchises) {
    const v = { ...views[f.id] }
    for (const p of known(frozen, f.id)) v[p.id] = viewFor(frozen, v, f.id, p, p.teamId === f.id)
    capacity[f.id] = { ...capacity[f.id]!, used: allocate(frozen, f.id, v, capacity[f.id]!.total) }
    views[f.id] = v
  }
  return { ...s, scouting: { views: pruneViews(s, views), capacity } }
}

/** The first look around of clubs that have just joined the league (Jeff, Dec 31): the year's scouting, like everyone else's at March 1. */
export function openScouting(s: GameState, teamIds: string[]): GameState {
  const capacity = { ...s.scouting.capacity }
  for (const id of teamIds) capacity[id] = { year: s.clock.leagueYear, total: capacityFor(s, id), used: 0, look: currentFirstLook(s, id) }
  const frozen: GameState = { ...s, scouting: { ...s.scouting, capacity } }
  const views = { ...frozen.scouting.views }
  for (const id of teamIds) {
    const v = { ...views[id] }
    for (const p of known(frozen, id)) v[p.id] = viewFor(frozen, v, id, p, p.teamId === id)
    capacity[id] = { ...capacity[id]!, used: allocate(frozen, id, v, capacity[id]!.total) }
    views[id] = v
  }
  return { ...s, scouting: { views: pruneViews(s, views), capacity } }
}

/**
 * Everyone knows what a year does to an aging player (Jeff, Dec 30): each opinion of him comes down by
 * what is usual for his age and position. Whether he aged better or worse than that is still for the
 * evaluators to find out. Without this, sure of what he used to be, they overrated a 32-year-old
 * running back by some 24 points and kept giving him the ball.
 */
function yearOlder(s: GameState, p: Player, v: OrganizationView): OrganizationView {
  const after = expectedFade(p, s.clock.leagueYear + 1 - p.birthYear, ageThresholds(s, p.position))
  if (after === p.attributes) return v
  const [was, now] = [actualPassRun(p), actualPassRun({ ...p, attributes: after })]
  const older = (x: Perception): Perception => ({ ...x, pass: Math.max(1, Math.round(x.pass - (was.pass - now.pass))), run: Math.max(1, Math.round(x.run - (was.run - now.run))) })
  return { ...v, ...(v.scout ? { scout: older(v.scout) } : {}), ...(v.gm ? { gm: older(v.gm) } : {}), ...(v.coach ? { coach: older(v.coach) } : {}) }
}

/**
 * End of the season: the franchise's own players have shown something in practice and, if they
 * played, in games (coach first, GM partly through the coach, medical check-ups); scouts learn
 * from the games of everyone else they follow, and lose track of those who didn't play. Then everyone is a year older.
 */
export function closeScoutingYear(s: GameState): GameState {
  const views: ScoutingState['views'] = {}
  for (const f of s.franchises) {
    const out: Record<string, OrganizationView> = {}
    for (const [id, v] of Object.entries(s.scouting.views[f.id] ?? {})) {
      const p = s.players.find((x) => x.id === id)
      if (!p) continue
      const line = s.season?.year === s.clock.leagueYear ? s.season.players[id] : undefined
      if (p.teamId === f.id) {
        out[id] = seasonEvidence(s, f.id, p, viewFor(s, { [id]: v }, f.id, p, true), line)
      }
      else out[id] = outsideEvidence(s, f.id, p, v, line)
      out[id] = yearOlder(s, p, out[id]!)
    }
    views[f.id] = out
  }
  return { ...s, scouting: { ...s.scouting, views: pruneViews(s, views) } }
}

/** The deciding evaluator's Organizational Value for a player at a franchise (without depth). */
export function appraisal(s: GameState, views: Record<string, OrganizationView>, teamId: string, p: Player): number {
  return organizationalValue(s, teamId, p, viewFor(s, views, teamId, p), deciderOf(s, teamId))
}
