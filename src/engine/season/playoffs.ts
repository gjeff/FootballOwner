import type { GameState, StandingsMark } from '@/types/game'
import type { PlayoffBracket, Postseason, ScheduledGame, SeasonState } from '@/types/season'
import { competitionRules } from '../rules/competition'
import { divisionWinners, rankContext, rankTeams, type RankContext } from './standings'

// Playoff qualification, seeding and postseason games (Schedule Generation, Standings & Playoffs
// §15-16), and the standings status markers (§17).
//
// With conferences each conference gets an equal share of PLAYOFF_TEAMS and its own bracket until
// the league championship; without, one league-wide bracket. Division winners take berths first
// and are seeded ahead of every wild card; each tier ranks by §12. Qualification and original
// seeds are frozen when the postseason begins. Byes go to the top seeds (next power of two minus
// the entrants); after each round the highest remaining seed plays the lowest, by original seed.
// The higher seed hosts every round before the neutral-site league championship.

type Conference = GameState['league']['alignment']['conferences'][number]

/** The conferences of the alignment, limited to active franchises; empty ones dropped. */
function activeConferences(s: GameState): Conference[] {
  const active = new Set(s.franchises.map((f) => f.id))
  return s.league.alignment.conferences
    .map((c) => ({ ...c, divisions: c.divisions.map((d) => ({ ...d, teamIds: d.teamIds.filter((id) => active.has(id)) })).filter((d) => d.teamIds.length) }))
    .filter((c) => c.divisions.length)
}

const teamsOf = (c: Conference) => c.divisions.flatMap((d) => d.teamIds)

/** The qualification pools: each conference with two of them, else the whole league as one. */
function pools(s: GameState): { id: string; name: string; conf: Conference }[] {
  const confs = activeConferences(s)
  if (confs.length > 1) return confs.map((c) => ({ id: c.id, name: c.name, conf: c }))
  const divisions = confs.flatMap((c) => c.divisions)
  return [{ id: 'league', name: s.league.name, conf: { id: 'league', name: s.league.name, divisions } }]
}

/** Configured playoff slots per bracket: equal shares with conferences (PLAYOFF_TEAMS is even there). */
function slotsPerPool(s: GameState, count: number): number {
  const rules = competitionRules(s)
  return count > 1 ? Math.floor(rules.playoffTeams / count) : rules.playoffTeams
}

/** One bracket's qualifiers in seed order: division winners first, then wild cards (§15). */
function seedPool(ctx: RankContext, conf: Conference, slots: number): { seeds: string[]; winners: string[] } {
  const winners = rankTeams(ctx, [...divisionWinners(ctx, conf).values()])
  const taken = winners.slice(0, slots)
  const rest = rankTeams(ctx, teamsOf(conf).filter((id) => !winners.includes(id)))
  return { seeds: [...taken, ...rest.slice(0, Math.max(0, slots - taken.length))], winners: taken }
}

/** Qualification and seeds from the final regular-season standings (§15-16). Null when there is no postseason. */
export function qualify(s: GameState, season: SeasonState): Postseason | null {
  const rules = competitionRules(s)
  if (rules.championshipFormat === 'none') return null
  const ctx = rankContext(s, season)
  const ps = pools(s)
  if (rules.championshipFormat === 'championshipGame') {
    // The top-ranked team of each conference, or the league's top two (review §17).
    const finalists = ps.length > 1 ? ps.map((p) => rankTeams(ctx, teamsOf(p.conf))[0]!).filter(Boolean) : rankTeams(ctx, teamsOf(ps[0]!.conf)).slice(0, 2)
    return { brackets: [], finalists }
  }
  const slots = slotsPerPool(s, ps.length)
  return {
    brackets: ps.map((p) => {
      const { seeds, winners } = seedPool(ctx, p.conf, slots)
      return { id: p.id, name: p.name, seeds, divisionWinners: winners }
    }),
  }
}

/** Rounds a bracket of `n` entrants plays before the league championship. */
export const bracketRounds = (n: number, conferences: boolean) => (n < 2 ? 0 : Math.ceil(Math.log2(n)) - (conferences ? 0 : 1))

/**
 * Playoff weeks the year needs, from the alignment and rules (before qualification is known):
 * each bracket's effective size is its slots or its teams, whichever is fewer.
 */
export function playoffWeeks(s: GameState): number {
  const rules = competitionRules(s)
  if (rules.championshipFormat !== 'playoffTournament') return 0
  const ps = pools(s)
  const slots = slotsPerPool(s, ps.length)
  return Math.max(0, ...ps.map((p) => bracketRounds(Math.min(slots, teamsOf(p.conf).length), ps.length > 1)))
}

/** Who a postseason game put out; null for any other game, or one not played. */
export function loserOf(season: SeasonState, g: ScheduledGame): string | null {
  if (!g.played || (g.phase !== 'Playoffs' && g.phase !== 'Championship')) return null
  const box = season.box[g.id]
  return box ? (box.score[0] > box.score[1] ? g.awayId : g.homeId) : null
}

/** The teams a bracket leaves out, best first. */
export function runnersUp(s: GameState, season: SeasonState, b: PlayoffBracket): string[] {
  const pool = pools(s).find((p) => p.id === b.id)
  return pool ? rankTeams(rankContext(s, season), teamsOf(pool.conf).filter((id) => !b.seeds.includes(id))) : []
}

/** Postseason losers so far. */
function losers(season: SeasonState): Set<string> {
  const out = new Set<string>()
  for (const g of season.games) {
    const id = loserOf(season, g)
    if (id) out.add(id)
  }
  return out
}

/** Seeds still alive in a bracket, in original seed order. */
const alive = (b: PlayoffBracket, out: Set<string>) => b.seeds.filter((id) => !out.has(id))

/** Pair the highest remaining seed with the lowest, and so on; the higher seed hosts. */
export function pairings<T>(teams: T[]): [T, T][] {
  const out: [T, T][] = []
  for (let i = 0; i < Math.floor(teams.length / 2); i++) out.push([teams[i]!, teams[teams.length - 1 - i]!])
  return out
}

/**
 * This Game Week's postseason games. Playoffs: each bracket plays its rounds in the last weeks of
 * the phase (a smaller bracket starts later); the first round gives byes to the top seeds.
 * Championship: the bracket champions (or the last two of a single bracket, or the finalists
 * chosen from the standings) at a neutral site.
 */
export function postseasonGames(s: GameState, phase: 'Playoffs' | 'Championship', week: number, date: string): ScheduledGame[] {
  const season = s.season
  const post = season?.postseason
  if (!season || !post) return []
  const out = losers(season)
  const conferences = post.brackets.length > 1
  const game = (bracket: string, i: number, [homeId, awayId]: [string, string], neutral: boolean): ScheduledGame => ({
    id: `g-${season.year}-${phase === 'Playoffs' ? 'po' : 'ch'}${week}-${bracket}-${i}`,
    phase, week, date, homeId, awayId, neutral, elimination: true, played: false, bracket,
  })
  if (phase === 'Playoffs') {
    const weeks = playoffWeeksFor(post)
    return post.brackets.flatMap((b) => {
      const rounds = bracketRounds(b.seeds.length, conferences)
      const round = week - (weeks - rounds)
      if (round < 1) return []
      const left = alive(b, out)
      const byes = round === 1 ? 2 ** Math.ceil(Math.log2(b.seeds.length)) - b.seeds.length : 0
      return pairings(left.slice(byes)).map((p, i) => game(b.id, i, p, false))
    })
  }
  let finalists: string[]
  if (post.finalists) finalists = post.finalists.filter((id) => !out.has(id))
  else if (conferences) finalists = post.brackets.map((b) => alive(b, out)[0]).filter((id): id is string => !!id)
  else finalists = alive(post.brackets[0] ?? { id: '', name: '', seeds: [], divisionWinners: [] }, out).slice(0, 2)
  return finalists.length === 2 ? [game('final', 0, [finalists[0]!, finalists[1]!], true)] : []
}

/** Playoff weeks the frozen brackets use (matches `playoffWeeks` for the alignment that made them). */
export const playoffWeeksFor = (post: Postseason) => Math.max(0, ...post.brackets.map((b) => bracketRounds(b.seeds.length, post.brackets.length > 1)))

/** Freeze qualification and seeds once the regular season is over (idempotent). */
export function freezePostseason(s: GameState): GameState {
  const season = s.season
  if (!season || season.year !== s.clock.leagueYear || season.postseason) return s
  if (s.clock.phase !== 'Playoffs' && s.clock.phase !== 'Championship' && s.clock.phase !== 'EndOfLeagueYear') return s
  return { ...s, season: { ...season, postseason: qualify(s, season) } }
}

/** A finalist that reached the championship without a game to play (a one-team bracket, say) when the other side is missing. */
export function soleFinalist(s: GameState): string | null {
  const post = s.season?.postseason
  if (!post || !s.season) return null
  const out = losers(s.season)
  const left = post.finalists ?? post.brackets.flatMap((b) => alive(b, out).slice(0, 1))
  const alivePost = left.filter((id) => !out.has(id))
  return alivePost.length === 1 ? alivePost[0]! : null
}

// ---- Status markers (§17) ----

/**
 * Status markers for every team. Live during the season by a simple, conservative bound check:
 * a team whose best possible finish only ties a cutoff is not marked (late is fine, premature
 * isn't). Once the season is complete they are exact. Which markers apply depends on the format:
 * playoffs x/y/z/e; a Championship Game without playoffs c/e; divisions add y in any format.
 */
export function statusMarks(s: GameState, season: SeasonState): Map<string, StandingsMark[]> {
  const rules = competitionRules(s)
  const format = rules.championshipFormat
  const marks = new Map<string, StandingsMark[]>(s.franchises.map((f) => [f.id, []]))
  const add = (id: string, m: StandingsMark) => marks.get(id)?.push(m)
  const remaining = new Map<string, number>()
  for (const g of season.games) {
    if (g.phase !== 'RegularSeason' || g.played) continue
    remaining.set(g.homeId, (remaining.get(g.homeId) ?? 0) + 1)
    remaining.set(g.awayId, (remaining.get(g.awayId) ?? 0) + 1)
  }
  const done = [...remaining.values()].every((n) => n === 0)
  const ctx = rankContext(s, season)
  const ps = pools(s)

  if (done && season.games.some((g) => g.phase === 'RegularSeason')) {
    // Exact, from the final standings.
    const post = season.postseason ?? qualify(s, season)
    for (const p of ps) for (const w of divisionWinners(ctx, p.conf).values()) add(w, 'y')
    if (format === 'playoffTournament' && post) {
      const qualified = new Set(post.brackets.flatMap((b) => b.seeds))
      for (const b of post.brackets) if (b.seeds[0]) add(b.seeds[0], 'z')
      for (const id of marks.keys()) add(id, qualified.has(id) ? 'x' : 'e')
    } else if (format === 'championshipGame' && post?.finalists) {
      for (const id of marks.keys()) add(id, post.finalists.includes(id) ? 'c' : 'e')
    }
    return sortMarks(marks)
  }

  const bound = (id: string) => {
    const t = season.standings[id]
    const w = t?.wins ?? 0
    const l = t?.losses ?? 0
    const tie = t?.ties ?? 0
    const rem = remaining.get(id) ?? 0
    const g = w + l + tie + rem
    if (!g) return { min: 0.5, max: 0.5 }
    return { min: (w + tie / 2) / g, max: (w + rem + tie / 2) / g }
  }
  const slots = format === 'playoffTournament' ? slotsPerPool(s, ps.length) : ps.length > 1 ? 1 : 2
  for (const p of ps) {
    const ids = teamsOf(p.conf)
    const divisions = p.conf.divisions.length > 1 ? p.conf.divisions : []
    for (const id of ids) {
      const me = bound(id)
      const others = ids.filter((o) => o !== id)
      const division = divisions.find((d) => d.teamIds.includes(id))
      const rivals = division ? division.teamIds.filter((o) => o !== id) : []
      const clinchedDivision = !!division && rivals.every((o) => me.min > bound(o).max)
      const canWinDivision = !!division && rivals.every((o) => bound(o).min <= me.max)
      const certainlyAhead = others.filter((o) => bound(o).min > me.max).length
      const possiblyAhead = others.filter((o) => bound(o).max >= me.min).length
      if (clinchedDivision) add(id, 'y')
      if (format === 'playoffTournament') {
        const otherDivisions = divisions.length ? divisions.length - 1 : 0
        if (possiblyAhead === 0) add(id, 'z')
        if ((clinchedDivision && slots >= divisions.length) || possiblyAhead + otherDivisions <= slots - 1) add(id, 'x')
        else if ((!division || !canWinDivision) && certainlyAhead >= slots) add(id, 'e')
      } else if (format === 'championshipGame') {
        if (possiblyAhead <= slots - 1) add(id, 'c')
        else if (certainlyAhead >= slots) add(id, 'e')
      }
    }
  }
  return sortMarks(marks)
}

const ORDER: StandingsMark[] = ['z', 'y', 'x', 'c', 'e']
function sortMarks(m: Map<string, StandingsMark[]>) {
  for (const [id, list] of m) m.set(id, ORDER.filter((x) => list.includes(x)))
  return m
}
