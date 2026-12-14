import { CONSENSUS_DECISIVE_SHARE } from '@/data/schedule'
import type { Franchise, GameState, SeasonResult } from '@/types/game'
import type { SeasonState, StatsHistory } from '@/types/season'
import { fireEvent } from '../events/engine'
import { teamFullName } from '../league/teamNames'
import { recordStandInSeason } from '../league/standinSeason'
import { competitionRules } from '../rules/competition'
import { franchiseFanCounts } from '../world/fans'
import { freezePostseason, soleFinalist, statusMarks } from './playoffs'
import { emptyTeamTotals } from './schedule'
import { finalRanks, rankContext, rankTeams, stableDraw, winPct } from './standings'

// End of League Year, first results step: the standings become each franchise's season record
// with its compact totals, final ranks, playoff seed and status markers; the season's alignment
// is kept with it; the champion is crowned (the championship game's winner, or with neither a
// Championship Game nor playoffs the consensus champion, §13); the season's player lines and league
// totals go into the permanent history. The season itself stays in place through the offseason
// (per-game detail), moving to `lastSeason` when the next schedule is built.

/** A franchise's Total Fans: its affiliated fans, casual and die-hard, across all its markets (review §15). */
export function totalFans(s: GameState, f: Franchise): number {
  const t = franchiseFanCounts(s.world, f).total
  return t.casual + t.dieHard
}

/**
 * The consensus champion (§13, changed by the review): the best winning percentage wins outright.
 * Among teams tied on it, the leader's point differential per game must beat the next team's by
 * at least CONSENSUS_DECISIVE_SHARE of the league's average points per team per game; otherwise a
 * popular vote decides (Total Fans, then a stable draw) and the title is disputed.
 */
export function consensusChampion(s: GameState, season: SeasonState): { champion: string; disputed: boolean } {
  const ids = s.franchises.map((f) => f.id)
  const pct = (id: string) => winPct(season.standings[id]) ?? 0
  const best = Math.max(...ids.map(pct))
  const tied = ids.filter((id) => Math.abs(pct(id) - best) < 1e-12)
  const perGame = (id: string) => {
    const t = season.standings[id] ?? emptyTeamTotals()
    const g = t.wins + t.losses + t.ties
    return g ? (t.pointsFor - t.pointsAgainst) / g : 0
  }
  if (tied.length === 1) return { champion: tied[0]!, disputed: false }
  const byDiff = [...tied].sort((a, b) => perGame(b) - perGame(a))
  const totals = ids.map((id) => season.standings[id]).filter((t) => t && t.games > 0)
  const teamGames = totals.reduce((t, x) => t + x!.games, 0)
  const avgPoints = teamGames ? totals.reduce((t, x) => t + x!.pointsFor, 0) / teamGames : 0
  if (perGame(byDiff[0]!) - perGame(byDiff[1]!) >= CONSENSUS_DECISIVE_SHARE * avgPoints && avgPoints > 0) return { champion: byDiff[0]!, disputed: false }
  const fans = (id: string) => totalFans(s, s.franchises.find((f) => f.id === id)!)
  const key = `${s.league.id}:${season.year}:vote`
  const vote = [...tied].sort((a, b) => fans(b) - fans(a) || stableDraw(`${key}:${b}`) - stableDraw(`${key}:${a}`))
  return { champion: vote[0]!, disputed: true }
}

export function closeSeason(start: GameState): GameState {
  const year = start.clock.leagueYear
  // Saves from before the engine (or a year without a schedule) still close on the stand-in.
  if (!start.season || start.season.year !== year || !start.season.games.some((g) => g.played)) return recordStandInSeason(start)
  if (start.franchises.some((f) => f.seasons.at(-1)?.year === year)) return start
  const s = freezePostseason(start)
  const season = s.season!
  const ctx = rankContext(s, season)
  const ids = s.franchises.map((f) => f.id)
  const ranks = finalRanks(ctx, s.league.alignment, ids)
  const marks = statusMarks(s, season)
  const seeds = new Map<string, number>()
  for (const b of season.postseason?.brackets ?? []) b.seeds.forEach((id, i) => seeds.set(id, i + 1))

  let best = season.champion && ids.includes(season.champion) ? season.champion : null
  let disputed = false
  if (!best && competitionRules(s).championshipFormat === 'none') ({ champion: best, disputed } = consensusChampion(s, season))
  // A finalist with no opponent left, or (should the title game not be played) the top of the standings.
  best ??= soleFinalist(s) ?? rankTeams(ctx, ids)[0]!

  const franchises = s.franchises.map((f) => {
    const t = season.standings[f.id] ?? emptyTeamTotals()
    const record: SeasonResult = {
      year, wins: t.wins, losses: t.losses, ties: t.ties, champion: f.id === best, pointsFor: t.pointsFor, pointsAgainst: t.pointsAgainst, totals: t,
      ...(ranks.get(f.id) ? { rank: ranks.get(f.id)! } : {}),
      ...(seeds.has(f.id) ? { seed: seeds.get(f.id)! } : {}),
      ...(marks.get(f.id)?.length ? { status: marks.get(f.id)! } : {}),
    }
    return { ...f, seasons: [...f.seasons, record] }
  })
  const players: StatsHistory['players'] = { ...s.stats.players }
  for (const [id, line] of Object.entries(season.players)) {
    if (!Object.keys(line.regular).length && !Object.keys(line.post).length) continue
    players[id] = [...(players[id] ?? []), { year, teamId: line.teamId, regular: line.regular, post: line.post }]
  }
  let next: GameState = {
    ...s,
    franchises,
    league: { ...s.league, alignmentHistory: { ...s.league.alignmentHistory, [year]: s.league.alignment } },
    champions: [...s.champions, { leagueYear: year, franchiseId: best }],
    stats: { players, league: [...s.stats.league, { year, ...season.league }] },
  }
  const champ = franchises.find((f) => f.id === best)!
  const record = champ.seasons.at(-1)!
  if (disputed) next = disputedChampionship(next, champ)
  return fireEvent(next, 'LEAGUE_CHAMPION', { teamId: best, teamName: teamFullName(champ), year, record: `${record.wins}-${record.losses}${record.ties ? `-${record.ties}` : ''}` })
}

/**
 * A title decided by popular vote (§14): major league news, repeatable while there is neither a
 * Championship Game nor playoffs, and the Championship Game becomes available at once if it isn't
 * already (discovery only; the owner still decides whether to adopt it).
 */
function disputedChampionship(s: GameState, champ: Franchise): GameState {
  let next = fireEvent(s, 'DISPUTED_CHAMPIONSHIP', { teamId: champ.id, teamName: teamFullName(champ), year: s.clock.leagueYear })
  if (!next.events.completed.CHAMPIONSHIP) next = fireEvent(next, 'CHAMPIONSHIP')
  return next
}
