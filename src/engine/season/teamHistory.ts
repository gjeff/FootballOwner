import type { Alignment, Franchise, GameState, SeasonResult } from '@/types/game'

// A franchise's whole history for the History screen (Jeff, Dec 30): its record, the trophy case,
// how it has done year by year, and where it stands against the other clubs. Completed seasons
// only; everything is worked out from records the save keeps for good.

export interface WonLost { wins: number; losses: number; ties: number }

export interface HistorySeason extends WonLost {
  year: number
  pct: number
  /** Final place in the league, out of how many; absent in seasons from before ranks were kept. */
  rank?: number
  teams: number
  champion: boolean
  conference: string | null
  division: string | null
  /** Reached the postseason or the title game. */
  postseason: boolean
}

export interface TeamHistory {
  teamId: string
  seasons: HistorySeason[]
  regular: WonLost
  post: WonLost
  pointsFor: number
  pointsAgainst: number
  /** The trophy case, oldest first. */
  championships: number[]
  conferences: { year: number; name: string }[]
  divisions: { year: number; name: string }[]
  appearances: number
  best: HistorySeason | null
}

export const pctOf = (r: WonLost): number => {
  const g = r.wins + r.losses + r.ties
  return g ? (r.wins + r.ties / 2) / g : 0
}

const divisionsIn = (a: Alignment | undefined) => (a?.conferences ?? []).reduce((t, c) => t + c.divisions.length, 0)

export function teamHistory(s: GameState, team: Franchise): TeamHistory {
  const all = [...s.franchises, ...s.foldedFranchises]
  const finals = new Map<number, Set<string>>()
  const played = new Map<number, Set<string>>()
  const post: WonLost = { wins: 0, losses: 0, ties: 0 }
  const closed = new Set(team.seasons.map((x) => x.year))
  for (const g of s.results) {
    if (g.phase !== 'Playoffs' && g.phase !== 'Championship') continue
    const into = g.phase === 'Championship' ? finals : played
    into.set(g.leagueYear, (into.get(g.leagueYear) ?? new Set()).add(g.homeId).add(g.awayId))
    if (!closed.has(g.leagueYear) || (g.homeId !== team.id && g.awayId !== team.id)) continue
    const margin = (g.homeScore - g.awayScore) * (g.homeId === team.id ? 1 : -1)
    if (margin > 0) post.wins++
    else if (margin < 0) post.losses++
    else post.ties++
  }

  const season = (r: SeasonResult): HistorySeason => {
    const a = s.league.alignmentHistory?.[r.year]
    const conf = a?.conferences.find((c) => c.divisions.some((d) => d.teamIds.includes(team.id)))
    const div = conf?.divisions.find((d) => d.teamIds.includes(team.id))
    const inFinal = !!finals.get(r.year)?.has(team.id)
    return {
      year: r.year, wins: r.wins, losses: r.losses, ties: r.ties, pct: pctOf(r),
      ...(r.rank ? { rank: r.rank.league } : {}),
      teams: all.filter((f) => f.seasons.some((x) => x.year === r.year)).length,
      champion: r.champion,
      // Two conferences send their champions to the title game.
      conference: a && a.conferences.length > 1 && inFinal ? (conf?.name ?? null) : null,
      // A division is only something to win where there is more than one in the conference, or the league.
      division: a && divisionsIn(a) > a.conferences.length && r.status?.includes('y') ? (div?.name ?? null) : null,
      postseason: inFinal || !!played.get(r.year)?.has(team.id) || r.seed !== undefined,
    }
  }
  const seasons = team.seasons.map(season).sort((x, y) => x.year - y.year)
  const total = (k: 'wins' | 'losses' | 'ties') => seasons.reduce((t, x) => t + x[k], 0)
  return {
    teamId: team.id, seasons, post,
    regular: { wins: total('wins'), losses: total('losses'), ties: total('ties') },
    pointsFor: team.seasons.reduce((t, x) => t + x.pointsFor, 0),
    pointsAgainst: team.seasons.reduce((t, x) => t + x.pointsAgainst, 0),
    championships: seasons.filter((x) => x.champion).map((x) => x.year),
    conferences: seasons.flatMap((x) => (x.conference ? [{ year: x.year, name: x.conference }] : [])),
    divisions: seasons.flatMap((x) => (x.division ? [{ year: x.year, name: x.division }] : [])),
    appearances: seasons.filter((x) => x.postseason).length,
    best: seasons.reduce<HistorySeason | null>((b, x) => (!b || Number(x.champion) - Number(b.champion) > 0 || (x.champion === b.champion && x.pct > b.pct) ? x : b), null),
  }
}

/** Place among the clubs, 1 = best; ties share the better place. */
export const placeOf = (values: number[], mine: number): number => 1 + values.filter((v) => v > mine + 1e-9).length
