import { teamFullName } from '@/engine/league/teamNames'
import { PHASES, type Alignment, type Franchise, type GameState, type StandingsMark } from '@/types/game'
import { statusMarks } from './playoffs'
import { finalRanks, rankContext } from './standings'

type Division = Alignment['conferences'][number]['divisions'][number]

// League Standings screen (Jeff, Dec 12): pure helpers, reading only. The current season once
// it is past the Preseason, otherwise the last completed season; any earlier season on request.
// Grouped by division (default), conference or the whole league, like nfl.com's standings.
//
// Rows come in competitive order (Schedule Generation §12): each group is ordered by its own
// ranking (a division by the division's, a conference by the conference's), live for the season
// being played and as stored for completed ones. Past seasons are grouped by the alignment they
// were played under (review §4). Status markers (§17) come with each row. Teams with a record
// that year but no place in its alignment go in their own "Other" group.

export type StandingsView = 'division' | 'conference' | 'league'

export interface StandingsRow {
  id: string
  name: string
  wins: number
  losses: number
  ties: number
  /** Win percentage, ties counting half; null before the team has played (shown as a dash). */
  pct: number | null
  pointsFor: number
  pointsAgainst: number
  net: number
  champion: boolean
  /** Competitive rank (1 = first) in the league, conference and division. */
  rank: { league: number; conference: number; division: number }
  /** Status markers, most significant first (§17). */
  marks: StandingsMark[]
}

export interface StandingsGroup {
  id: string
  name: string
  /** Division view: the conference the division belongs to, shown as a heading above its divisions. */
  conference?: string
  rows: StandingsRow[]
}

const allFranchises = (s: GameState): Franchise[] => [...s.franchises, ...s.foldedFranchises]

/** Past the Preseason: the Regular Season, the postseason or the End of League Year. */
export const pastPreseason = (s: GameState) => PHASES.indexOf(s.clock.phase) > PHASES.indexOf('Preseason')

/** Years that can be shown, newest first: the current season once past the Preseason, then every completed season. */
export function standingsYears(s: GameState): number[] {
  const years = new Set<number>()
  if (pastPreseason(s)) years.add(s.clock.leagueYear)
  for (const f of allFranchises(s)) for (const r of f.seasons) years.add(r.year)
  return [...years].sort((a, b) => b - a)
}

/** The year the screen opens on; the current year (no games yet) when no season has been completed. */
export const defaultStandingsYear = (s: GameState): number => standingsYears(s)[0] ?? s.clock.leagueYear

const pctOf = (w: number, l: number, t: number) => (w + l + t ? (w + t / 2) / (w + l + t) : null)

function row(f: Franchise, w: number, l: number, t: number, pf: number, pa: number, champion: boolean, rank: StandingsRow['rank'], marks: StandingsMark[]): StandingsRow {
  return { id: f.id, name: teamFullName(f), wins: w, losses: l, ties: t, pct: pctOf(w, l, t), pointsFor: pf, pointsAgainst: pa, net: pf - pa, champion, rank, marks }
}

/** Before final ranks were kept: win percentage, then point difference per game, then points scored per game. */
const byRecord = (a: StandingsRow, b: StandingsRow) => {
  const g = (r: StandingsRow) => Math.max(1, r.wins + r.losses + r.ties)
  return (b.pct ?? 0.5) - (a.pct ?? 0.5) || b.net / g(b) - a.net / g(a) || b.pointsFor / g(b) - a.pointsFor / g(a) || a.name.localeCompare(b.name)
}

/** The alignment a season was played under: kept with completed seasons, the current one otherwise. */
export const alignmentFor = (s: GameState, year: number): Alignment => s.league.alignmentHistory?.[year] ?? s.league.alignment

/** Every team's line for a year, in league standings order. A year still being played reads the live standings. */
export function standingsRows(s: GameState, year: number): StandingsRow[] {
  const completed = allFranchises(s).flatMap((f) => {
    const r = f.seasons.find((x) => x.year === year)
    const rank = r?.rank ?? { league: 0, conference: 0, division: 0 }
    return r ? [row(f, r.wins, r.losses, r.ties, r.pointsFor, r.pointsAgainst, r.champion, rank, r.status ?? [])] : []
  })
  if (completed.length) {
    const ordered = completed.some((r) => !r.rank.league) ? completed.sort(byRecord) : completed.sort((a, b) => a.rank.league - b.rank.league)
    // Seasons from before ranks were kept: their order stands in for every level.
    ordered.forEach((r, i) => { if (!r.rank.league) r.rank = { league: i + 1, conference: i + 1, division: i + 1 } })
    return ordered
  }
  if (year !== s.clock.leagueYear) return []
  const season = s.season?.year === year ? s.season : null
  const ids = s.franchises.map((f) => f.id)
  const ranks = season ? finalRanks(rankContext(s, season), s.league.alignment, ids) : null
  const marks = season && season.games.some((g) => g.phase === 'RegularSeason' && g.played) ? statusMarks(s, season) : null
  return s.franchises
    .map((f, i) => {
      const t = season?.standings[f.id]
      const rank = ranks?.get(f.id) ?? { league: i + 1, conference: i + 1, division: i + 1 }
      return row(f, t?.wins ?? 0, t?.losses ?? 0, t?.ties ?? 0, t?.pointsFor ?? 0, t?.pointsAgainst ?? 0, season?.champion === f.id, rank, marks?.get(f.id) ?? [])
    })
    .sort((a, b) => a.rank.league - b.rank.league)
}

/** The views a season's alignment supports: a level whose groups have no names isn't shown. */
export function standingsViews(s: GameState, year = s.clock.leagueYear): StandingsView[] {
  const confs = alignmentFor(s, year).conferences
  const views: StandingsView[] = []
  if (confs.some((c) => c.divisions.some((d) => d.name))) views.push('division')
  if (confs.length > 1 || confs.some((c) => c.name)) views.push('conference')
  views.push('league')
  return views
}

/**
 * The alignment ordered for the owner (Jeff, Dec 12): his conference first and his division first
 * within it, the rest of its divisions alphabetically; other conferences list divisions with the
 * same names in that same order (West, East, North, South in both), any others after.
 */
export function ownerOrderedAlignment(s: GameState, alignment: Alignment = s.league.alignment): Alignment['conferences'] {
  const mine = s.userFranchiseId
  const has = (d: Division) => d.teamIds.includes(mine)
  const confs = [...alignment.conferences].sort((a, b) => Number(b.divisions.some(has)) - Number(a.divisions.some(has)))
  const own = confs[0]?.divisions ?? []
  const order = [...own].sort((a, b) => Number(has(b)) - Number(has(a)) || a.name.localeCompare(b.name)).map((d) => d.name)
  const rank = (d: Division) => {
    const i = order.indexOf(d.name)
    return i < 0 ? order.length : i
  }
  return confs.map((c) => ({ ...c, divisions: [...c.divisions].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name)) }))
}

/** The rows grouped for a view, each group in its own standings order. Teams outside the alignment come last, as Other. */
export function standingsGroups(s: GameState, rows: StandingsRow[], view: StandingsView, year = s.clock.leagueYear): StandingsGroup[] {
  if (view === 'league') return [{ id: 'league', name: s.league.name, rows }]
  const placed = new Set<string>()
  const pick = (ids: string[]) => {
    const want = new Set(ids)
    const level = view === 'conference' ? 'conference' : 'division'
    const out = rows.filter((r) => want.has(r.id)).sort((a, b) => a.rank[level] - b.rank[level])
    for (const r of out) placed.add(r.id)
    return out
  }
  const conferences = ownerOrderedAlignment(s, alignmentFor(s, year))
  const groups: StandingsGroup[] =
    view === 'conference'
      ? conferences.map((c) => ({ id: c.id, name: c.name || s.league.name, rows: pick(c.divisions.flatMap((d) => d.teamIds)) }))
      : conferences.flatMap((c) =>
          c.divisions.map((d) => ({ id: d.id, name: d.name || c.name || s.league.name, conference: c.name || undefined, rows: pick(d.teamIds) })),
        )
  const other = rows.filter((r) => !placed.has(r.id))
  if (other.length) groups.push({ id: 'other', name: 'Other', rows: other })
  return groups.filter((g) => g.rows.length)
}
