import { teamFullName } from '@/engine/league/teamNames'
import { PHASES, type Alignment, type Franchise, type GameState } from '@/types/game'

type Division = Alignment['conferences'][number]['divisions'][number]

// League Standings screen (Jeff, Dec 12): pure helpers, reading only. The current season once
// it is past the Preseason, otherwise the last completed season; any earlier season on request.
// Grouped by division (default), conference or the whole league, like nfl.com's standings.
//
// Alignment history isn't saved: every year is grouped by the current alignment. Teams with a
// record that year but no place in it (folded since) go in their own "Other" group. Revisit when
// the Schedule Generation design adds realignment.

export type StandingsView = 'division' | 'conference' | 'league'

export interface StandingsRow {
  id: string
  name: string
  wins: number
  losses: number
  ties: number
  /** Win percentage, ties counting half (the standings order's rule). */
  pct: number
  pointsFor: number
  pointsAgainst: number
  net: number
  champion: boolean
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

const pctOf = (w: number, l: number, t: number) => (w + l + t ? (w + t / 2) / (w + l + t) : 0)

function row(f: Franchise, w: number, l: number, t: number, pf: number, pa: number, champion: boolean): StandingsRow {
  return { id: f.id, name: teamFullName(f), wins: w, losses: l, ties: t, pct: pctOf(w, l, t), pointsFor: pf, pointsAgainst: pa, net: pf - pa, champion }
}

/** Standings order: win percentage, then point difference, then points scored (as `standingsOrder`). */
const byStandings = (a: StandingsRow, b: StandingsRow) =>
  b.pct - a.pct || b.net - a.net || b.pointsFor - a.pointsFor || a.name.localeCompare(b.name)

/** Every team's line for a year, in standings order. A year still being played reads the live standings. */
export function standingsRows(s: GameState, year: number): StandingsRow[] {
  const completed = allFranchises(s).flatMap((f) => {
    const r = f.seasons.find((x) => x.year === year)
    return r ? [row(f, r.wins, r.losses, r.ties, r.pointsFor, r.pointsAgainst, r.champion)] : []
  })
  if (completed.length) return completed.sort(byStandings)
  if (year !== s.clock.leagueYear) return []
  const season = s.season?.year === year ? s.season : null
  return s.franchises
    .map((f) => {
      const t = season?.standings[f.id]
      return row(f, t?.wins ?? 0, t?.losses ?? 0, t?.ties ?? 0, t?.pointsFor ?? 0, t?.pointsAgainst ?? 0, season?.champion === f.id)
    })
    .sort(byStandings)
}

/** The views the current alignment supports: a level whose groups have no names isn't shown. */
export function standingsViews(s: GameState): StandingsView[] {
  const confs = s.league.alignment.conferences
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
export function ownerOrderedAlignment(s: GameState): Alignment['conferences'] {
  const mine = s.userFranchiseId
  const has = (d: Division) => d.teamIds.includes(mine)
  const confs = [...s.league.alignment.conferences].sort((a, b) => Number(b.divisions.some(has)) - Number(a.divisions.some(has)))
  const own = confs[0]?.divisions ?? []
  const order = [...own].sort((a, b) => Number(has(b)) - Number(has(a)) || a.name.localeCompare(b.name)).map((d) => d.name)
  const rank = (d: Division) => {
    const i = order.indexOf(d.name)
    return i < 0 ? order.length : i
  }
  return confs.map((c) => ({ ...c, divisions: [...c.divisions].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name)) }))
}

/** The rows grouped for a view; each group keeps standings order. Teams outside the alignment come last, as Other. */
export function standingsGroups(s: GameState, rows: StandingsRow[], view: StandingsView): StandingsGroup[] {
  if (view === 'league') return [{ id: 'league', name: s.league.name, rows }]
  const placed = new Set<string>()
  const pick = (ids: string[]) => {
    const want = new Set(ids)
    const out = rows.filter((r) => want.has(r.id))
    for (const r of out) placed.add(r.id)
    return out
  }
  const conferences = ownerOrderedAlignment(s)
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
