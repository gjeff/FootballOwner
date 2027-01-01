import {
  CASUAL_FANS,
  DIEHARD_FANS,
  FAME,
  FOLD_LEAGUE_LOSS,
  FOOTBALL_SHARE,
  FRANCHISE_FANS,
  IN_SEASON,
  LEAGUE_INTEREST,
  LOCAL_BIAS_PERSISTENCE,
  MAX_EXPOSURE,
  MEDIA_EXPOSURE,
  NOVELTY,
  PERFORMANCE,
  SATURATION_STEEPNESS,
  SPORTS_INTEREST,
  TRADITION,
  type FanLevel,
} from '@/data/popularity'
import type { GameState, SeasonResult, Franchise } from '@/types/game'
import type { TeamSeasonTotals } from '@/types/season'
import type { FranchiseFinances } from '@/types/finance'
import type { LeagueFinances } from '@/types/league'
import { type DemographicsRecord, type FanDemographics, type GeoGroup, type WorldState } from '@/types/world'
import { marketingStrength } from '../finance/estimators'
import { activeAgreements } from '../finance/media'
import { activeLeagueAgreements } from '../finance/league/media'
import type { Rng } from '../util/rng'
import { footballShareOf, mapGroups, orderPcts } from './demographics'
import { affiliatedPct, exclusivePopulations, groupEntries, groupsByLevel, levelFor, reconcileFans, type GroupEntry } from './fans'
import { interestFor } from './events'
import { reachIn } from '../events/innovations'
import { ruleAdjustments } from '../rules/effects'
import { mediumAccessibility, TIER_REACH } from '../technology/media'
import { STRIKE } from '@/data/labor'

type TechView = Pick<GameState, 'technology'>

// Popularity: Sport, League & Franchise (see "Detail - Popularity").
// Popularity is the demographic percentages and nothing else: General Sports Interest,
// football's share of it, league fans among football fans, and each franchise's casual and
// die-hard fans. People only move between neighbouring categories, and franchises compete
// for one shared pool of unaffiliated league fans.
//
// Cadence follows §24.7 (see advancePopularity and weekPopularity). Game Enjoyment comes from each
// game's actual play (./enjoyment); Tradition Disruption is still neutral. Reach by level (reachIn) is still the Popularity §14.3 placeholder;
// media exposure already counts each medium's accessibility (Technology & Infrastructure §5.8).

const LEVELS: FanLevel[] = ['metro', 'market', 'national']
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** About 1 well below the tendency, 0.5 at it, near 0 well above. Never a hard limit. */
export const soft = (ratio: number, tendency: number) => 1 / (1 + Math.exp(SATURATION_STEEPNESS * (ratio / tendency - 1)))


/**
 * Exposure from a franchise's media agreements, by the levels they reach (§18.2). Each
 * agreement counts in proportion to how many people can use its medium (T&I §5.8).
 */
/** `blackout` is the share of local television a home blackout leaves in the home metro (1 = none). */
export function franchiseExposure(s: TechView, fin: FranchiseFinances | undefined, year: number, blackout = 1): Record<FanLevel, number> {
  const out: Record<FanLevel, number> = { metro: 0, market: 0, national: 0 }
  if (!fin) return out
  for (const a of activeAgreements(fin, year)) {
    const exposure = MEDIA_EXPOSURE[a.popularity] * mediumAccessibility(s, a.category, year)
    // A home blackout keeps a franchise's own televised games off screens in its own metro.
    const dark = a.category === 'television' || a.category === 'cable' ? blackout : 1
    for (const level of TIER_REACH[a.reach]) out[level] += exposure * (level === 'metro' ? dark : 1)
  }
  for (const level of LEVELS) out[level] = Math.min(MAX_EXPOSURE, out[level])
  return out
}

export const leagueExposure = (s: TechView, lf: LeagueFinances | null, year: number) =>
  lf
    ? Math.min(
        MAX_EXPOSURE,
        activeLeagueAgreements(lf, year).reduce((t, a) => t + MEDIA_EXPOSURE[a.popularity] * mediumAccessibility(s, a.category, year), 0),
      )
    : 0

// ---- Franchise performance (§15) ----

export const winPct = (r: SeasonResult) => {
  const games = r.wins + r.losses + r.ties
  return games > 0 ? (r.wins + 0.5 * r.ties) / games : 0.5
}

export interface Performance {
  /** Last season, absolute and against expectations. -1..1. */
  season: number
  /** Success over the recent window, weighted by how much history there is. -1..1. */
  sustained: number
  champion: boolean
}

export function performanceOf(seasons: SeasonResult[]): Performance {
  const last = seasons.at(-1)
  if (!last) return { season: 0, sustained: 0, champion: false }
  const wp = winPct(last)
  const before = seasons.slice(-1 - PERFORMANCE.window, -1)
  const expectation = before.length ? before.reduce((t, r) => t + winPct(r), 0) / before.length : PERFORMANCE.defaultExpectation
  const season = clamp(PERFORMANCE.absolute * (wp - 0.5) * 2 + PERFORMANCE.relative * (wp - expectation) * 2, -1, 1)
  const recent = seasons.slice(-PERFORMANCE.window)
  const avg = recent.reduce((t, r) => t + winPct(r), 0) / recent.length
  const sustained = clamp((avg - 0.5) * 2 * (recent.length / PERFORMANCE.window), -1, 1)
  return { season, sustained, champion: last.champion }
}

/** 1 + the new-franchise attention boost, from how many seasons it has played before the last one. */
export const novelty = (team: Pick<Franchise, 'seasons' | 'establishedYear'>) =>
  // An established franchise of a takeover league isn't new to anyone.
  team.establishedYear !== undefined ? 1 : 1 + NOVELTY.boost * 0.5 ** (Math.max(0, (team.seasons?.length ?? 0) - 1) / NOVELTY.halfLife)

/** The franchise's three best-known players against the neutral level (§16.4). Roughly -0.2..1.6. */
export function fameScore(s: Pick<GameState, 'players'>, teamId: string): number {
  const top = s.players
    .filter((p) => p.teamId === teamId)
    .map((p) => p.fame ?? 0)
    .sort((a, b) => b - a)
    .slice(0, 3)
  const avg = top.length ? top.reduce((a, b) => a + b, 0) / top.length : 0
  return (avg - FAME.neutral) / 50
}

/** What draws fans to a franchise at a level, or puts them off: each adds to 1 and multiplies its base attraction (§14.1). */
export type Draw = 'media' | 'season' | 'sustained' | 'championship' | 'stadium' | 'fame' | 'pricing'

export function drawsOf(s: GameState, team: Franchise, exposure: Record<FanLevel, number>, perf: Performance, fame: number): Record<FanLevel, Record<Draw, number>> {
  const fin = s.finances[team.id]
  const stadium = fin ? (fin.stadium.quality - 50) / 50 : 0
  const pricing = fin ? Math.max(0, fin.policies.ticketPricing - 60) / 40 : 0
  const W = FRANCHISE_FANS
  const at = (level: FanLevel): Record<Draw, number> => ({
    media: W.media[level] * exposure[level],
    season: W.performance[level] * perf.season,
    sustained: W.sustained[level] * perf.sustained,
    championship: perf.champion ? W.championship[level] : 0,
    stadium: W.stadium[level] * stadium,
    fame: W.fame[level] * fame,
    pricing: -W.pricing[level] * pricing,
  })
  return { metro: at('metro'), market: at('market'), national: at('national') }
}

/** Share of a level's unaffiliated league fans a franchise would attract this year (§13.2, §14.1). */
function attraction(s: GameState, team: Franchise, reach: Record<FanLevel, number>, exposure: Record<FanLevel, number>, perf: Performance, fame: number): Record<FanLevel, number> {
  const mkt = marketingStrength(s.finances[team.id]?.policies.marketing ?? 50)
  const W = FRANCHISE_FANS
  const draws = drawsOf(s, team, exposure, perf, fame)
  const out = {} as Record<FanLevel, number>
  for (const level of LEVELS) {
    const modifier = clamp(Object.values(draws[level]).reduce((t, d) => t + d, 1), ...W.modifierLimits)
    out[level] = W.acquisition[level] * reach[level] * mkt ** W.marketing[level] * modifier * novelty(team)
  }
  return out
}

// ---- The annual step ----

interface TeamWork {
  team: Franchise
  fans: Record<FanLevel, FanDemographics>
  attraction: Record<FanLevel, number>
  exposure: Record<FanLevel, number>
  perf: Performance
}

const withFans = (t: TeamWork): Franchise => ({ ...t.team, fans: { metro: { ...t.fans.metro }, market: { ...t.fans.market }, national: { ...t.fans.national } } })

/**
 * Share of a group the league reaches through its franchises: several combine with diminishing
 * returns (§10.4). Buzz multiplies the league's acquisition there while nearby franchises are new.
 */
function presenceIn(w: WorldState, teams: Franchise[], entry: GroupEntry, reach: Record<FanLevel, number>): { presence: number; buzz: number } {
  let missing = 1
  let buzz = 1
  for (const t of teams) {
    const level = levelFor(w, t, entry)
    if (!level) continue
    const weight = LEAGUE_INTEREST.presence[level] * reach[level]
    missing *= 1 - weight
    buzz += weight * (novelty(t) - 1)
  }
  return { presence: 1 - missing, buzz }
}

// ---- Cadence (Popularity §24.7) ----
// Annual, at the Start of League Year: General Sports Interest and football's long-run share,
// die-hard cooling and commitment. Each regular-season Game Week: Game Enjoyment's effect on the
// sport, league fans' growth and attrition, and casual franchise fans' growth and attrition. The
// Game Week rates are the yearly ones spread over the season's weeks, so a season of ordinary
// weeks moves fans about as much as one yearly step did.

/**
 * Start of League Year, after population growth: the annual part of popularity, judged on the
 * season just completed (`state.clock.leagueYear - 1`). Order follows §20.4: interest, die-hard
 * attrition, commitment, then validation. League and casual fans moved during the season.
 */
export function advancePopularity(state: GameState, world: WorldState, rng: Rng): { world: WorldState; teams: Franchise[] } {
  const year = world.year
  const reach = reachIn(state, year)
  const lf = state.leagueFinances
  const leagueMkt = marketingStrength(lf?.marketing ?? 50)
  const { temporary, persistent } = interestFor(state.worldEvents.schedule, year)
  // Tradition Disruption (§7.11). STAND-IN until it is measured from play: none.
  const disruption = 0

  // 1. General Sports Interest and Sport Popularity, area by area, each pulled toward its own gap.
  //    Enjoyment's effect on the sport comes each Game Week (weekPopularity).
  const nationNoise = new Map<string, { sports: number; football: number }>()
  const noiseFor = (nationId: string) => {
    let n = nationNoise.get(nationId)
    if (!n) nationNoise.set(nationId, (n = { sports: rng.normal(0, SPORTS_INTEREST.nationalNoise), football: rng.normal(0, FOOTBALL_SHARE.nationalNoise) }))
    return n
  }
  const S = SPORTS_INTEREST
  const F = FOOTBALL_SHARE
  const w = mapGroups(world, (g, nationId): GeoGroup => {
    const n = noiseFor(nationId)
    const sportsTarget = Math.min(S.ceiling, (S.equilibrium + persistent.sports) * g.sportsBias ** LOCAL_BIAS_PERSISTENCE)
    const sports = clamp(g.sportsFanPct + S.reversion * (sportsTarget - g.sportsFanPct) + n.sports + rng.normal(0, S.localNoise) + temporary.sports, 0, S.ceiling)
    const share = footballShareOf(g)
    const shareTarget = Math.min(F.ceiling, (F.potential + persistent.footballShare) * g.footballBias ** LOCAL_BIAS_PERSISTENCE)
    const leagueRatio = g.footballFanPct > 0 ? g.leagueFanPct / g.footballFanPct : 0
    const nextShare = clamp(
      share +
        F.reversion * (shareTarget - share) +
        F.leagueLift * leagueRatio -
        TRADITION.sport * disruption * leagueRatio +
        F.marketing * leagueMkt * reach.national +
        n.football +
        rng.normal(0, F.localNoise) +
        temporary.footballShare,
      0,
      F.ceiling,
    )
    return orderPcts({ ...g, sportsFanPct: sports, footballFanPct: nextShare * sports })
  })

  // 2. Die-hards cool to casual, faster after sustained failure; 3. some casual fans commit,
  //    faster with sustained success, up to a share of the fan base (§13.5, §21.4).
  const teams = state.franchises.map((team): Franchise => {
    const perf = performanceOf(team.seasons ?? [])
    const fans = { metro: { ...team.fans.metro }, market: { ...team.fans.market }, national: { ...team.fans.national } }
    const boost = 1 + DIEHARD_FANS.successBoost * Math.max(0, perf.sustained)
    for (const level of LEVELS) {
      const f = fans[level]
      const cooling =
        f.dieHardFanPct * DIEHARD_FANS.attrition * (1 + DIEHARD_FANS.failureSensitivity * Math.max(0, -perf.sustained)) * (1 + TRADITION.dieHardAttrition * disruption)
      f.casualFanPct += cooling
      f.dieHardFanPct -= cooling
      const all = f.casualFanPct + f.dieHardFanPct
      if (all <= 0) continue
      const moved = f.casualFanPct * DIEHARD_FANS.conversion * boost * soft(f.dieHardFanPct / all, DIEHARD_FANS.saturation)
      f.casualFanPct -= moved
      f.dieHardFanPct += moved
    }
    return { ...team, fans }
  })

  // 4. Validate the hierarchy.
  return validateFans(w, teams)
}

/**
 * Performance during a season (§15): this season's record so far, blended with last season's
 * until enough games are in. Sustained success and the champion are last season's (annual).
 */
export function inSeasonPerformance(team: Pick<Franchise, 'seasons'>, totals: Pick<TeamSeasonTotals, 'games' | 'wins' | 'losses' | 'ties'> | undefined, year: number): Performance {
  const prior = performanceOf(team.seasons ?? [])
  const games = totals?.games ?? 0
  if (!games || !totals) return prior
  const now = performanceOf([...(team.seasons ?? []), { year, wins: totals.wins, losses: totals.losses, ties: totals.ties, champion: false, pointsFor: 0, pointsAgainst: 0 }])
  const weight = games / (games + IN_SEASON.priorGames)
  return { ...prior, season: weight * now.season + (1 - weight) * prior.season }
}

/**
 * One regular-season Game Week of popularity (§24.4): enjoyment of the week's games moves the
 * sport and the league; league fans drift away or are drawn in; casual franchise fans drift back
 * to the pool or are attracted from it. `weeks` is the number of regular-season Game Weeks: each
 * yearly rate is spread over them. `enjoyment` is the week's Game Enjoyment, -1..1.
 */
export function weekPopularity(state: GameState, enjoyment: number, weeks: number): { world: WorldState; teams: Franchise[] } {
  const share = 1 / Math.max(1, weeks)
  const per = (yearly: number) => 1 - (1 - clamp(yearly, 0, 0.999)) ** share
  const year = state.clock.leagueYear
  const reach = reachIn(state, year)
  const lf = state.leagueFinances
  const leagueMkt = marketingStrength(lf?.marketing ?? 50)
  const leagueMedia = leagueExposure(state, lf, year)
  // Tradition Disruption (§7.11). STAND-IN until it is measured from play: none.
  const disruption = 0
  // Labor §21.2: a Game Week played during a strike drives league fans away and puts new ones off,
  // on top of what replacement football does to enjoyment. Spread like any yearly rate: a whole
  // season on strike costs what the yearly step charged for that many strike games.
  const striking = !!lf?.labor.strike
  const strikeAttrition = striking ? 1 + STRIKE.popularity.attritionPerGame * weeks : 1
  const strikeAcquisition = striking ? 1 - Math.min(STRIKE.popularity.maxAcquisitionLoss, STRIKE.popularity.acquisitionPerGame * weeks) : 1

  // 1. Enjoyment and the sport (§5, §7).
  const F = FOOTBALL_SHARE
  const w = mapGroups(state.world, (g): GeoGroup => {
    const next = clamp(footballShareOf(g) + F.enjoyment * enjoyment * share, 0, F.ceiling)
    return orderPcts({ ...g, footballFanPct: next * g.sportsFanPct })
  })

  // 2. Casual franchise attrition, by this season's results so far.
  const standings = state.season?.year === year ? state.season.standings : {}
  const blackout = ruleAdjustments(state).localTvExposure
  const work: TeamWork[] = state.franchises.map((team) => {
    const perf = inSeasonPerformance(team, standings[team.id], year)
    const exposure = franchiseExposure(state, state.finances[team.id], year, blackout)
    const fans = { metro: { ...team.fans.metro }, market: { ...team.fans.market }, national: { ...team.fans.national } }
    for (const level of LEVELS) {
      const yearly = clamp(
        ((CASUAL_FANS.attrition * (1 - CASUAL_FANS.performanceSensitivity * perf.season)) / (1 + CASUAL_FANS.exposureRetention * exposure[level])) *
          (1 + TRADITION.casualAttrition * disruption),
        ...CASUAL_FANS.attritionLimits,
      )
      fans[level].casualFanPct *= 1 - per(yearly)
    }
    return { team, fans, exposure, perf, attraction: attraction(state, team, reach, exposure, perf, fameScore(state, team.id)) }
  })
  const teamsNow = work.map(withFans)

  // 3. League fans: the unaffiliated drift away without reasons to stay; football fans outside
  //    the league are drawn in where the league is present and promoted (§10, §22.3).
  for (const entry of groupEntries(w)) {
    const g = entry.group
    const { presence, buzz } = presenceIn(w, teamsNow, entry, reach)
    const awareness = presence + reach.national * (LEAGUE_INTEREST.marketing * leagueMkt + LEAGUE_INTEREST.media * leagueMedia)
    const unaffiliated = Math.max(0, g.leagueFanPct - affiliatedPct(w, teamsNow, entry))
    const attrition = (LEAGUE_INTEREST.attrition * (1 - LEAGUE_INTEREST.enjoyment * enjoyment) * (1 + TRADITION.leagueAttrition * disruption) * strikeAttrition) / (1 + 2 * awareness)
    let league = g.leagueFanPct - unaffiliated * per(attrition)
    const ratio = g.footballFanPct > 0 ? league / g.footballFanPct : 1
    const rate =
      LEAGUE_INTEREST.acquisition * Math.min(1.5, awareness) * buzz * (1 + LEAGUE_INTEREST.enjoyment * enjoyment) * (1 - TRADITION.newFans * disruption) * strikeAcquisition * soft(ratio, LEAGUE_INTEREST.saturation)
    league += Math.max(0, g.footballFanPct - league) * per(rate)
    g.leagueFanPct = clamp(league, 0, g.footballFanPct)
  }

  // 4. Franchise acquisition from the unaffiliated pool, group by group. Every franchise's claim
  //    is made together and scaled back to what is there, so order never matters (§20.4).
  const cap = per(FRANCHISE_FANS.claimCap)
  const gains = work.map(() => ({ metro: 0, market: 0, national: 0 }))
  for (const entry of groupEntries(w)) {
    const unaffiliated = Math.max(0, entry.group.leagueFanPct - affiliatedPct(w, teamsNow, entry))
    if (unaffiliated <= 0) continue
    const claims = work.map((t) => {
      const level = levelFor(w, t.team, entry)
      return level ? { level, rate: per(t.attraction[level]) } : null
    })
    const total = claims.reduce((sum, c) => sum + (c?.rate ?? 0), 0)
    if (total <= 0) continue
    const scale = Math.min(1, cap / total)
    claims.forEach((c, i) => {
      if (c) gains[i]![c.level] += c.rate * scale * unaffiliated * entry.group.population
    })
  }
  work.forEach((t, i) => {
    const pops = exclusivePopulations(w, t.team.cityId)
    for (const level of LEVELS) if (pops[level] > 0) t.fans[level].casualFanPct += gains[i]![level] / pops[level]
  })

  // 5. Validate the hierarchy.
  return validateFans(w, work.map(withFans))
}

/**
 * Keep every group's franchise fans within its league fans (§20.3). A franchise's percentage is
 * one figure for a whole level, so it can claim slightly more than a smaller group has: people
 * affiliated with a franchise are league fans, so the group's league fans rise to match, up to
 * its football fans. Only past that are the franchises scaled back.
 */
export function validateFans<T extends Pick<Franchise, 'cityId' | 'fans'>>(world: WorldState, teams: T[]): { world: WorldState; teams: T[] } {
  const w = mapGroups(world, (g) => ({ ...g }))
  for (const entry of groupEntries(w)) {
    const g = entry.group
    const claimed = affiliatedPct(w, teams, entry)
    if (claimed > g.leagueFanPct) g.leagueFanPct = Math.min(g.footballFanPct, claimed)
  }
  return { world: w, teams: reconcileFans(w, teams) }
}

/**
 * A franchise folds: its fans return to the unaffiliated league pool, except a share of each
 * kind who lose interest in the league altogether. Call before the team is removed.
 */
export function releaseFans(world: WorldState, teams: Franchise[], teamId: string): WorldState {
  const team = teams.find((t) => t.id === teamId)
  if (!team) return world
  const w = mapGroups(world, (g) => ({ ...g }))
  for (const entry of groupEntries(w)) {
    const level = levelFor(w, team, entry)
    if (!level) continue
    const g = entry.group
    const f = team.fans[level]
    g.leagueFanPct = Math.max(0, g.leagueFanPct - f.casualFanPct * FOLD_LEAGUE_LOSS.casual - f.dieHardFanPct * FOLD_LEAGUE_LOSS.dieHard)
  }
  return w
}

// ---- Measurements for the screens (§3.3) ----

export interface AudienceCounts {
  population: number
  sports: number
  football: number
  league: number
}

/** Inclusive counts for a set of groups. */
export function audienceOf(entries: GroupEntry[]): AudienceCounts {
  const out = { population: 0, sports: 0, football: 0, league: 0 }
  for (const { group: g } of entries) {
    out.population += g.population
    out.sports += g.population * g.sportsFanPct
    out.football += g.population * g.footballFanPct
    out.league += g.population * g.leagueFanPct
  }
  return out
}

/** League Popularity: league fans as a share of football fans, nationally. */
export function leaguePopularity(w: WorldState): number {
  const a = audienceOf(groupEntries(w))
  return a.football > 0 ? a.league / a.football : 0
}

/** Football fans as a share of the whole population, nationally. */
export function sportPopularity(w: WorldState): number {
  const a = audienceOf(groupEntries(w))
  return a.population > 0 ? a.football / a.population : 0
}

/** The whole of one nation. */
export const nationAudience = (w: WorldState, nationId: string) => audienceOf(groupEntries(w).filter((e) => e.nationId === nationId))

export interface FranchiseAudience extends AudienceCounts {
  /** League fans not affiliated with any franchise: who the franchises compete for. */
  unaffiliated: number
  casual: number
  dieHard: number
}

/** A franchise's metro, the rest of its market, and the rest of its nation, with its own fans in each. */
export function franchiseAudience(w: WorldState, teams: Franchise[], team: Franchise): Record<FanLevel, FranchiseAudience> {
  const levels = groupsByLevel(w, team.cityId)
  const out = {} as Record<FanLevel, FranchiseAudience>
  for (const level of LEVELS) {
    const base = audienceOf(levels[level])
    const unaffiliated = levels[level].reduce((t, e) => t + e.group.population * Math.max(0, e.group.leagueFanPct - affiliatedPct(w, teams, e)), 0)
    out[level] = {
      ...base,
      unaffiliated,
      casual: base.population * team.fans[level].casualFanPct,
      dieHard: base.population * team.fans[level].dieHardFanPct,
    }
  }
  return out
}

/** Whole-nation counts for a past year, from its demographics record. Every nation, summed. */
export function audienceFromRecord(rec: DemographicsRecord): AudienceCounts {
  const out = { population: 0, sports: 0, football: 0, league: 0 }
  for (const t of Object.values(rec.nations)) {
    out.population += t.population
    out.sports += t.sports
    out.football += t.football
    out.league += t.league
  }
  return out
}
