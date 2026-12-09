import { competitionRules, regularSeasonGames } from '@/engine/rules/competition'
import type { GameState, SeasonResult } from '@/types/game'
import { createRng, type Rng } from '../util/rng'
import { fireEvent } from '../events/engine'
import { teamFullName } from './teamNames'

/**
 * STAND-IN for the season until Schedule Generation and the game simulation exist (step 7):
 * each week the teams are paired at random and each game is a coin flip, as the first draft
 * did before it had a game sim. With an odd team count one team sits out each week. Finance,
 * popularity and labor read these records. The champion follows the Championship Format rule:
 * the best record, the winner of a title game between the top two, or of a seeded playoff
 * tournament, each game a coin flip too (Rules §9: always crown a champion). Championship gate
 * accounting (neutral site, 40% to each finalist) comes with the game simulation.
 */
export function recordStandInSeason(state: GameState): GameState {
  const year = state.clock.leagueYear
  if (state.franchises.some((f) => f.seasons.at(-1)?.year === year)) return state
  const rng = createRng(state.rngState)
  const wins = new Map(state.franchises.map((f) => [f.id, 0]))
  const losses = new Map(state.franchises.map((f) => [f.id, 0]))
  for (let week = 0; week < regularSeasonGames(state); week++) {
    const order = state.franchises.map((f) => f.id)
    for (let i = order.length - 1; i > 0; i--) {
      const j = rng.int(0, i)
      ;[order[i], order[j]] = [order[j]!, order[i]!]
    }
    for (let i = 0; i + 1 < order.length; i += 2) {
      const [winner, loser] = rng.next() < 0.5 ? [order[i]!, order[i + 1]!] : [order[i + 1]!, order[i]!]
      wins.set(winner, wins.get(winner)! + 1)
      losses.set(loser, losses.get(loser)! + 1)
    }
  }
  const tiebreak = new Map(state.franchises.map((f) => [f.id, rng.next()]))
  const pct = (id: string) => wins.get(id)! / Math.max(1, wins.get(id)! + losses.get(id)!)
  const seeded = state.franchises
    .map((f) => f.id)
    .sort((a, b) => pct(b) - pct(a) || tiebreak.get(b)! - tiebreak.get(a)!)
  const best = crown(state, seeded, rng)
  const franchises = state.franchises.map((f) => {
    const season: SeasonResult = { year, wins: wins.get(f.id)!, losses: losses.get(f.id)!, ties: 0, champion: f.id === best, pointsFor: 0, pointsAgainst: 0 }
    return { ...f, seasons: [...f.seasons, season] }
  })
  const next = { ...state, franchises, champions: [...state.champions, { leagueYear: year, franchiseId: best }], rngState: rng.state() }
  const champ = franchises.find((f) => f.id === best)!
  const record = champ.seasons.at(-1)!
  return fireEvent(next, 'LEAGUE_CHAMPION', { teamId: best, teamName: teamFullName(champ), year, record: `${record.wins}-${record.losses}` })
}

/** The champion under the Championship Format in force; `seeded` is the standings, best first. */
function crown(state: GameState, seeded: string[], rng: Rng): string {
  const rules = competitionRules(state)
  const coin = (a: string, b: string) => (rng.next() < 0.5 ? a : b)
  if (rules.championshipFormat === 'championshipGame' && seeded.length >= 2) return coin(seeded[0]!, seeded[1]!)
  if (rules.championshipFormat === 'playoffTournament' && seeded.length >= 2) {
    // Single elimination, best seed against worst; top seeds get byes to fill the bracket.
    let field = seeded.slice(0, Math.min(rules.playoffTeams, seeded.length))
    while (field.length > 1) {
      const size = 2 ** Math.ceil(Math.log2(field.length))
      const byes = size - field.length
      const playing = field.slice(byes)
      const winners: string[] = []
      for (let i = 0; i < playing.length / 2; i++) winners.push(coin(playing[i]!, playing[playing.length - 1 - i]!))
      field = [...field.slice(0, byes), ...winners]
    }
    return field[0]!
  }
  return seeded[0]!
}
