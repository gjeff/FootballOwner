import type { Alignment, GameState } from '@/types/game'
import type { SeasonState, TeamSeasonTotals } from '@/types/season'

// Competitive standings and tiebreakers (Schedule Generation, Standings & Playoffs §12).
// Regular-season games only. Ranking order within a league, conference or division:
//  1. winning percentage, ties counting half;
//  2. head-to-head winning percentage among the tied teams (only when every tied team has played
//     every other one and each has played the same number of games within the group);
//  3. point differential per completed game;
//  4. points scored per completed game;
//  5. a deterministic draw, stable for the League Year across refreshes and reloads.
// Each step is applied to the whole remaining tied group, never pairwise; when a step separates
// teams, the next step continues for each unresolved subgroup (no restart). Division and
// conference records and Total Fans are not competitive tiebreakers.

const EPS = 1e-12

/** Wins, losses and ties as a winning percentage; null with no completed games (shown as a dash). */
export function winPct(t: Pick<TeamSeasonTotals, 'wins' | 'losses' | 'ties'> | undefined): number | null {
  if (!t) return null
  const g = t.wins + t.losses + t.ties
  return g ? (t.wins + t.ties / 2) / g : null
}

const completed = (t: TeamSeasonTotals | undefined) => (t ? t.wins + t.losses + t.ties : 0)

/** FNV-1a: a stable number in [0, 1) for the final draw. */
export function stableDraw(key: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h / 4294967296
}

/** Played regular-season results as [home, away, homeScore, awayScore]. */
function regularResults(season: SeasonState): [string, string, number, number][] {
  const out: [string, string, number, number][] = []
  for (const g of season.games) {
    if (g.phase !== 'RegularSeason' || !g.played) continue
    const box = season.box[g.id]
    if (box) out.push([g.homeId, g.awayId, box.score[0], box.score[1]])
  }
  return out
}

/** Head-to-head winning percentage within the group, or null when the step doesn't apply (§12). */
function headToHead(results: [string, string, number, number][], group: string[]): Map<string, number> | null {
  const inGroup = new Set(group)
  const games = new Map(group.map((id) => [id, 0]))
  const points = new Map(group.map((id) => [id, 0]))
  const met = new Set<string>()
  for (const [h, a, hs, as] of results) {
    if (!inGroup.has(h) || !inGroup.has(a)) continue
    games.set(h, games.get(h)! + 1)
    games.set(a, games.get(a)! + 1)
    points.set(h, points.get(h)! + (hs > as ? 1 : hs === as ? 0.5 : 0))
    points.set(a, points.get(a)! + (as > hs ? 1 : hs === as ? 0.5 : 0))
    met.add(h < a ? `${h}|${a}` : `${a}|${h}`)
  }
  if (met.size !== (group.length * (group.length - 1)) / 2) return null
  const counts = new Set(games.values())
  if (counts.size !== 1) return null
  return new Map(group.map((id) => [id, points.get(id)! / games.get(id)!]))
}

export interface RankContext {
  standings: Record<string, TeamSeasonTotals>
  results: [string, string, number, number][]
  /** Makes the final draw stable for the League Year. */
  drawKey: string
}

export function rankContext(s: Pick<GameState, 'league'>, season: SeasonState): RankContext {
  return { standings: season.standings, results: regularResults(season), drawKey: `${s.league.id}:${season.year}` }
}

type Step = (ctx: RankContext, group: string[]) => Map<string, number> | null

const STEPS: Step[] = [
  // An undefined rate isn't zero: it ranks as an even record until the team has played.
  (ctx, group) => new Map(group.map((id) => [id, winPct(ctx.standings[id]) ?? 0.5])),
  (ctx, group) => headToHead(ctx.results, group),
  (ctx, group) =>
    new Map(group.map((id) => {
      const t = ctx.standings[id]
      const g = completed(t)
      return [id, g ? (t!.pointsFor - t!.pointsAgainst) / g : 0]
    })),
  (ctx, group) =>
    new Map(group.map((id) => {
      const t = ctx.standings[id]
      const g = completed(t)
      return [id, g ? t!.pointsFor / g : 0]
    })),
  (ctx, group) => new Map(group.map((id) => [id, stableDraw(`${ctx.drawKey}:${[...group].sort().join(',')}:${id}`)])),
]

function rankFrom(ctx: RankContext, group: string[], step: number): string[] {
  if (group.length <= 1 || step >= STEPS.length) return group
  const key = STEPS[step]!(ctx, group)
  if (!key) return rankFrom(ctx, group, step + 1)
  const sorted = [...group].sort((a, b) => key.get(b)! - key.get(a)! || a.localeCompare(b))
  const out: string[] = []
  for (let i = 0; i < sorted.length; ) {
    let j = i + 1
    while (j < sorted.length && Math.abs(key.get(sorted[j]!)! - key.get(sorted[i]!)!) <= EPS) j++
    out.push(...rankFrom(ctx, sorted.slice(i, j), step + 1))
    i = j
  }
  return out
}

/** The teams in competitive order, best first (§12). */
export const rankTeams = (ctx: RankContext, ids: string[]): string[] => rankFrom(ctx, [...ids], 0)

type Conference = Alignment['conferences'][number]

/** Each division's winner, by division id (§15: decided by the same ranking). */
export function divisionWinners(ctx: RankContext, conf: Conference): Map<string, string> {
  const out = new Map<string, string>()
  if (conf.divisions.length < 2) return out
  for (const d of conf.divisions) {
    const top = rankTeams(ctx, d.teamIds)[0]
    if (top) out.set(d.id, top)
  }
  return out
}

/** Every team's place in the league, its conference and its division (1 = first). */
export function finalRanks(ctx: RankContext, alignment: Alignment, ids: string[]): Map<string, { league: number; conference: number; division: number }> {
  const present = new Set(ids)
  const out = new Map<string, { league: number; conference: number; division: number }>()
  rankTeams(ctx, ids).forEach((id, i) => out.set(id, { league: i + 1, conference: i + 1, division: i + 1 }))
  for (const c of alignment.conferences) {
    rankTeams(ctx, c.divisions.flatMap((d) => d.teamIds).filter((id) => present.has(id))).forEach((id, i) => (out.get(id)!.conference = i + 1))
    for (const d of c.divisions) rankTeams(ctx, d.teamIds.filter((id) => present.has(id))).forEach((id, i) => (out.get(id)!.division = i + 1))
  }
  return out
}
