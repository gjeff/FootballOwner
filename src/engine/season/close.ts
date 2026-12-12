import type { GameState, SeasonResult } from '@/types/game'
import type { StatsHistory } from '@/types/season'
import { fireEvent } from '../events/engine'
import { teamFullName } from '../league/teamNames'
import { recordStandInSeason } from '../league/standinSeason'
import { emptyTeamTotals, standingsOrder } from './schedule'

// End of League Year, first results step (replaces the stand-in season): the standings become
// each franchise's season record with its compact totals, the champion is crowned (the
// championship game's winner, or the best record when there is none), and the season's player
// lines and league totals go into the permanent history. The season itself stays in place
// through the offseason (per-game detail), moving to `lastSeason` when the next schedule is built.

export function closeSeason(s: GameState): GameState {
  const year = s.clock.leagueYear
  const season = s.season
  // Saves from before the engine (or a year without a schedule) still close on the stand-in.
  if (!season || season.year !== year || !season.games.some((g) => g.played)) return recordStandInSeason(s)
  if (s.franchises.some((f) => f.seasons.at(-1)?.year === year)) return s
  const order = standingsOrder(season, s.franchises.map((f) => f.id))
  const best = season.champion && s.franchises.some((f) => f.id === season.champion) ? season.champion : order[0]!
  const franchises = s.franchises.map((f) => {
    const t = season.standings[f.id] ?? emptyTeamTotals()
    const record: SeasonResult = { year, wins: t.wins, losses: t.losses, ties: t.ties, champion: f.id === best, pointsFor: t.pointsFor, pointsAgainst: t.pointsAgainst, totals: t }
    return { ...f, seasons: [...f.seasons, record] }
  })
  const players: StatsHistory['players'] = { ...s.stats.players }
  for (const [id, line] of Object.entries(season.players)) {
    if (!Object.keys(line.regular).length && !Object.keys(line.post).length) continue
    players[id] = [...(players[id] ?? []), { year, teamId: line.teamId, regular: line.regular, post: line.post }]
  }
  const next: GameState = {
    ...s,
    franchises,
    champions: [...s.champions, { leagueYear: year, franchiseId: best }],
    stats: { players, league: [...s.stats.league, { year, ...season.league }] },
  }
  const champ = franchises.find((f) => f.id === best)!
  const record = champ.seasons.at(-1)!
  return fireEvent(next, 'LEAGUE_CHAMPION', { teamId: best, teamName: teamFullName(champ), year, record: `${record.wins}-${record.losses}${record.ties ? `-${record.ties}` : ''}` })
}
