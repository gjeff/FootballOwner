import { regularSeasonGames } from '@/engine/rules/competition'
import type { GameState, SeasonResult } from '@/types/game'
import { createRng } from '../util/rng'

/**
 * STAND-IN for the season until Schedule Generation and the game simulation exist (step 7):
 * each week the teams are paired at random and each game is a coin flip, as the first draft
 * did before it had a game sim. With an odd team count one team sits out each week. Finance,
 * popularity and labor read these records. The champion is the best record (standings).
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
  const best = state.franchises
    .map((f) => f.id)
    .reduce((a, b) => (pct(b) > pct(a) || (pct(b) === pct(a) && tiebreak.get(b)! > tiebreak.get(a)!) ? b : a))
  const franchises = state.franchises.map((f) => {
    const season: SeasonResult = { year, wins: wins.get(f.id)!, losses: losses.get(f.id)!, ties: 0, champion: f.id === best, pointsFor: 0, pointsAgainst: 0 }
    return { ...f, seasons: [...f.seasons, season] }
  })
  return { ...state, franchises, champions: [...state.champions, { leagueYear: year, franchiseId: best }], rngState: rng.state() }
}
