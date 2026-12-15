import { getEra } from '@/data/eras'
import type { Franchise, GameState, SeasonResult, TeamColors } from '@/types/game'
import type { NewGameConfig } from '@/types/newGame'
import { advance, closeDecision } from '../phases/advance'
import { replaceFranchise } from '../finance/league/edit'
import { closeSeason } from '../season/close'
import { raiseStaffVacancies, releaseStaff } from '../staff/hiring'
import { createNewGame } from './newGame'
import { cleanAbbreviation, isValidAbbreviation, teamFullName } from './teamNames'

// Continue an Existing League (Jeff, Dec 14). The league is generated with every franchise run by
// the AI, rosters and staff included, and one season is played on a copy to give it a history:
// the year before the start year (an 1890 start shows 1889). The league the player takes over is
// the one generated, with that season's records as its past; the copy is thrown away, so the
// season leaves no injuries, aging or stats behind. He then picks his team, renames it if he
// likes, and starts without its GM and coaches: hiring is his first decision. Its stadium is his.

/** One franchise's line in the prior season, for the team list. */
export interface PriorSeasonRow {
  franchiseId: string
  name: string
  wins: number
  losses: number
  ties: number
  champion: boolean
  /** League-wide place, 1 = first; teams with the same record share it. */
  place: number
  tied: boolean
}

export interface PreparedLeague {
  /** The league at the Start of League Year of the start year, no owner yet. Not saved until claimed. */
  state: GameState
  prior: PriorSeasonRow[]
  priorYear: number
}

/** Play the current League Year to its end with every decision taken as the AI would, and close the season. */
function playOutYear(start: GameState): GameState {
  let s = start
  for (let guard = 0; guard < 400 && s.clock.phase !== 'EndOfLeagueYear' && !s.gameOver; guard++) {
    for (const d of s.decisions) {
      const teamId = d.refs.franchiseId
      if (d.kind === 'franchiseFailure' && typeof teamId === 'string') s = replaceFranchise(s, teamId)
      s = closeDecision(s, d.id)
    }
    s = advance(s, { kind: 'endOfPhase' }).state
  }
  return closeSeason(s)
}

const winPct = (r: Pick<SeasonResult, 'wins' | 'losses' | 'ties'>) => {
  const g = r.wins + r.losses + r.ties
  return g ? (r.wins + r.ties / 2) / g : 0
}

/**
 * Generate an existing league and play one season on a copy. `config.cityId` is optional here:
 * the player hasn't picked a team yet.
 */
export function prepareExistingLeague(config: Omit<NewGameConfig, 'cityId'> & { cityId?: string }, seed: number = Date.now()): PreparedLeague {
  const era = getEra(config.startYear)
  const cityId = config.cityId ?? era.takeover?.slots[0] ?? era.cityIds[0]!
  const state = createNewGame({ ...config, cityId, leagueType: 'existing' }, seed, { noOwner: true })
  const played = playOutYear(state)
  const year = state.clock.leagueYear
  const priorYear = year - 1
  const results = new Map<string, SeasonResult>()
  for (const f of played.franchises) {
    const r = f.seasons.find((x) => x.year === year)
    if (r) results.set(f.id, r)
  }
  // Order by the season's final ranking (tiebreakers applied), then show equal records as shared places.
  const rows = state.franchises
    .map((f) => ({ f, r: results.get(f.id) }))
    .filter((x): x is { f: Franchise; r: SeasonResult } => !!x.r)
    .sort((a, b) => (a.r.champion ? -1 : b.r.champion ? 1 : 0) || (a.r.rank?.league ?? 99) - (b.r.rank?.league ?? 99) || winPct(b.r) - winPct(a.r))
  const prior: PriorSeasonRow[] = rows.map(({ f, r }, i) => {
    const same = rows.filter((x) => !x.r.champion && !r.champion && x.r.wins === r.wins && x.r.losses === r.losses && x.r.ties === r.ties)
    const first = rows.findIndex((x) => same.includes(x))
    return {
      franchiseId: f.id, name: teamFullName(f), wins: r.wins, losses: r.losses, ties: r.ties, champion: r.champion,
      place: same.length > 1 ? first + 1 : i + 1, tied: same.length > 1,
    }
  })
  // The season becomes the league's past, a year earlier.
  const franchises = state.franchises.map((f) => {
    const r = results.get(f.id)
    return r ? { ...f, seasons: [...f.seasons, { ...r, year: priorYear }] } : f
  })
  // Its player stats too (Jeff, Dec 15: leaders and career lines for that year). Only players of
  // the league as it starts (the copy also signed and drafted new ones), each under the team he
  // is on now, since the copy's in-season moves didn't happen in the league he takes over.
  const onTeam = new Map(state.players.map((p) => [p.id, p.teamId]))
  const statPlayers = { ...state.stats.players }
  for (const [id, rows] of Object.entries(played.stats.players)) {
    const r = rows.find((x) => x.year === year)
    const teamId = onTeam.get(id)
    if (!r || !teamId) continue
    statPlayers[id] = [...(statPlayers[id] ?? []), { ...r, year: priorYear, teamId }]
  }
  const leagueTotals = played.stats.league.find((x) => x.year === year)
  const stats = { players: statPlayers, league: leagueTotals ? [...state.stats.league, { ...leagueTotals, year: priorYear }] : state.stats.league }
  const champion = prior.find((p) => p.champion)
  return {
    state: { ...state, franchises, stats, champions: champion ? [...state.champions, { leagueYear: priorYear, franchiseId: champion.franchiseId }] : state.champions },
    prior,
    priorYear,
  }
}

export interface TeamIdentity {
  name?: string
  mascot?: string
  abbreviation?: string
  colors?: TeamColors
}

/**
 * A club's name, mascot, abbreviation and colors, as given. A blank or invalid field, or an
 * abbreviation another club uses, keeps the club's own. Also how the owner fixes them later from
 * Team Settings (Jeff, Dec 14).
 */
export function setTeamIdentity(s: GameState, teamId: string, identity: TeamIdentity): GameState {
  const team = s.franchises.find((f) => f.id === teamId)
  if (!team) return s
  const taken = s.franchises.filter((f) => f.id !== teamId).map((f) => f.abbreviation)
  const abbr = cleanAbbreviation(identity.abbreviation ?? '')
  const renamed: Franchise = {
    ...team,
    name: identity.name?.trim() || team.name,
    mascot: identity.mascot?.trim() || team.mascot,
    abbreviation: isValidAbbreviation(abbr) && !taken.includes(abbr) ? abbr : team.abbreviation,
    ...(identity.colors ? { colors: { ...identity.colors } } : {}),
  }
  return { ...s, franchises: s.franchises.map((f) => (f.id === teamId ? renamed : f)) }
}

/**
 * The player takes over one franchise of a prepared league: he becomes its owner, its GM and
 * coaches leave (back to the pool) and his hiring decisions open, and it carries the name,
 * mascot, abbreviation and colors he gave it (its own by default). The roster and stadium stay.
 */
export function claimFranchise(prepared: GameState, teamId: string, identity: TeamIdentity = {}): GameState {
  const team = prepared.franchises.find((f) => f.id === teamId)
  if (!team) throw new Error(`Unknown franchise ${teamId}`)
  const taken = prepared.franchises.filter((f) => f.id !== teamId).map((f) => f.abbreviation)
  const abbr = cleanAbbreviation(identity.abbreviation ?? '')
  const renamed: Franchise = {
    ...team,
    name: identity.name?.trim() || team.name,
    mascot: identity.mascot?.trim() || team.mascot,
    abbreviation: isValidAbbreviation(abbr) && !taken.includes(abbr) ? abbr : team.abbreviation,
    ...(identity.colors ? { colors: identity.colors } : {}),
  }
  const fin = prepared.finances[teamId]
  const s: GameState = {
    ...prepared,
    userFranchiseId: teamId,
    // Anything raised while the league had no owner was for nobody (Jeff, Dec 14: a second
    // "hire a GM" whose button went nowhere).
    decisions: prepared.decisions.filter((d) => d.refs.franchiseId !== ''),
    franchises: prepared.franchises.map((f) => (f.id === teamId ? renamed : f)),
    finances: fin ? { ...prepared.finances, [teamId]: { ...fin, owner: null } } : prepared.finances,
  }
  return raiseStaffVacancies(releaseStaff(s, teamId))
}
