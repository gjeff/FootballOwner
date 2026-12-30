import type { GameState } from '@/types/game'
import type { Postseason, ScheduledGame, SeasonState } from '@/types/season'
import { competitionRules } from '../rules/competition'
import { bracketRounds, loserOf, pairings, playoffWeeksFor, qualify, runnersUp } from './playoffs'

// The playoff picture on the Standings screen (Jeff, Dec 29): who is in and where they are seeded
// if the season ended today; once the postseason starts, the real bracket with its scores.
// Reading only.
//
// Matchups after the first round can't be drawn ahead, because every round pairs the best seed
// left with the worst (§16): those spots say who they are waiting for.

export interface BracketSlot {
  teamId: string | null
  seed: number | null
  /** What the spot is waiting for while no team is in it: "Seed 3", "Lowest left". */
  label: string
  score: number | null
  won: boolean
}
export interface BracketGame { key: string; slots: [BracketSlot, BracketSlot]; played: boolean }
export interface BracketRound { name: string; byes: BracketSlot[]; games: BracketGame[] }
export interface BracketPool {
  id: string
  name: string
  /** Seeds in order. teamId is null before any game has been played. */
  seeds: { seed: number; teamId: string | null; divisionWinner: boolean }[]
  /** The best teams outside the field. Only while it is still being decided. */
  next: string[]
  rounds: BracketRound[]
}
export interface PlayoffPicture {
  /** waiting: no games yet, so only seeds. projected: if the season ended today. final: the field is set. */
  status: 'waiting' | 'projected' | 'final'
  /** Empty when the title is decided by one game straight from the standings. */
  pools: BracketPool[]
  final: BracketGame
  champion: string | null
}

const seasonFor = (s: GameState, year: number): SeasonState | null => [s.season, s.lastSeason].find((x) => x?.year === year) ?? null

/** Null when that season has no playoffs, or is an earlier one whose games are no longer kept. */
export function playoffPicture(s: GameState, year: number): PlayoffPicture | null {
  const season = seasonFor(s, year)
  const current = year === s.clock.leagueYear
  if (!season || (!current && !season.postseason)) return null
  if (!season.postseason && competitionRules(s).championshipFormat === 'none') return null
  const post = season.postseason ?? qualify(s, season)
  if (!post) return null

  const started = season.games.some((g) => g.phase === 'RegularSeason' && g.played)
  const status = season.postseason ? 'final' : started ? 'projected' : 'waiting'
  const team = (id: string | undefined) => (status === 'waiting' ? null : (id ?? null))
  const out = new Set(season.games.map((g) => loserOf(season, g)).filter((id): id is string => !!id))
  const conferences = post.brackets.length > 1

  const played = (g: ScheduledGame, seedOf: (id: string) => number | null): BracketGame => {
    const score = g.played ? season.box[g.id]?.score : undefined
    const slot = (teamId: string, i: 0 | 1): BracketSlot => ({ teamId, seed: seedOf(teamId), label: '', score: score?.[i] ?? null, won: !!score && score[i] > score[1 - i]! })
    return { key: g.id, slots: [slot(g.homeId, 0), slot(g.awayId, 1)], played: g.played }
  }

  const pools = post.brackets.map((b): BracketPool => {
    const seedOf = (id: string) => b.seeds.indexOf(id) + 1 || null
    const seedSlot = (id: string): BracketSlot => ({ teamId: team(id), seed: seedOf(id), label: `Seed ${seedOf(id)}`, score: null, won: false })
    const count = bracketRounds(b.seeds.length, conferences)
    const offset = playoffWeeksFor(post) - count
    const rounds: BracketRound[] = []
    let entrants = b.seeds.length
    let earlierDone = true
    for (let r = 1; r <= count; r++) {
      const byes = r === 1 ? 2 ** Math.ceil(Math.log2(entrants)) - entrants : 0
      const real = season.games.filter((g) => g.phase === 'Playoffs' && g.bracket === b.id && g.week === r + offset)
      let games: BracketGame[]
      if (real.length) games = real.map((g) => played(g, seedOf))
      else if (r === 1 || (status === 'final' && earlierDone)) {
        const left = r === 1 ? b.seeds : b.seeds.filter((id) => !out.has(id))
        games = pairings(left.slice(byes)).map(([x, y], i) => ({ key: `${b.id}-${r}-${i}`, slots: [seedSlot(x), seedSlot(y)], played: false }))
      } else {
        // The teams resting in round one are sure to be here, and are the best seeds left.
        const known = r === 2 ? (rounds[0]?.byes ?? []) : []
        const spots = Array.from({ length: entrants }, (_, i) => known[i] ?? waiting(i, entrants, known.length, rounds.at(-1)!.name))
        games = pairings(spots).map((slots, i) => ({ key: `${b.id}-${r}-${i}`, slots, played: false }))
      }
      rounds.push({ name: roundName(r, count, entrants, conferences), byes: b.seeds.slice(0, byes).map(seedSlot), games })
      earlierDone = games.every((g) => g.played)
      entrants = byes + games.length
    }
    return {
      id: b.id,
      name: b.name,
      seeds: b.seeds.map((id, i) => ({ seed: i + 1, teamId: team(id), divisionWinner: b.divisionWinners.includes(id) })),
      next: status === 'projected' ? runnersUp(s, season, b).slice(0, 2) : [],
      rounds,
    }
  })

  return { status, pools, final: finalGame(s, season, post, out, team, played), champion: season.champion }
}

/** Spot `i` of a round whose teams aren't known, best seed first. */
function waiting(i: number, entrants: number, known: number, before: string): BracketSlot {
  const nth = (n: number) => (n ? '2nd-' : '')
  const label =
    entrants - known === 1 || entrants === 2 ? `${before.replace(/s$/, '')} winner`
    : i < entrants / 2 ? (i > 1 ? 'Higher seed' : `${nth(i)}best left`)
    : entrants - 1 - i > 1 ? 'Lower seed' : `${nth(entrants - 1 - i)}lowest left`
  return { teamId: null, seed: null, label: label[0]!.toUpperCase() + label.slice(1), score: null, won: false }
}

/** By how many teams are left, so a six-team and an eight-team field both end in a Semifinal. */
function roundName(r: number, count: number, entrants: number, conferences: boolean): string {
  if (r === count) return conferences ? 'Conference final' : 'Semifinals'
  if (r === count - 1 && entrants > 2) return conferences ? 'Semifinals' : 'Quarterfinals'
  return ['First round', 'Second round', 'Third round'][r - 1] ?? `Round ${r}`
}

function finalGame(
  s: GameState, season: SeasonState, post: Postseason, out: Set<string>,
  team: (id: string | undefined) => string | null,
  played: (g: ScheduledGame, seedOf: (id: string) => number | null) => BracketGame,
): BracketGame {
  const seedOf = (id: string) => post.brackets.map((b) => b.seeds.indexOf(id) + 1).find((n) => n > 0) ?? null
  const real = season.games.find((g) => g.phase === 'Championship')
  if (real) return played(real, seedOf)
  const slot = (teamId: string | null, label: string): BracketSlot => ({ teamId, seed: teamId ? seedOf(teamId) : null, label, score: null, won: false })
  if (post.finalists) {
    const names = s.league.alignment.conferences.filter((c) => c.divisions.some((d) => d.teamIds.length)).map((c) => c.name)
    const label = (i: number) => (names.length > 1 ? `Best in ${names[i]}` : i ? '2nd place' : '1st place')
    return { key: 'final', slots: [slot(team(post.finalists[0]), label(0)), slot(team(post.finalists[1]), label(1))], played: false }
  }
  const only = post.brackets.length === 1
  const sides = only ? [post.brackets[0]!, post.brackets[0]!] : post.brackets
  const left = sides.map((b, i) => {
    const alive = b.seeds.filter((id) => !out.has(id))
    // One team left in each conference, or two in a single bracket.
    return season.postseason && alive.length === (only ? 2 : 1) ? alive[only ? i : 0]! : null
  })
  const label = (i: number) => (only ? 'Semifinal winner' : `${sides[i]!.name} champion`)
  return { key: 'final', slots: [slot(left[0] ?? null, label(0)), slot(left[1] ?? null, label(1))], played: false }
}
