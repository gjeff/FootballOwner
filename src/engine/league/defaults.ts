import { AI_SETTINGS_SPREAD, BUDGET_ANCHORS, PHILOSOPHY_ANCHORS, TEAM_SETTINGS_DEFAULTS } from '@/data/teamSettings'
import type { GameState, TeamSettings } from '@/types/game'
import { getEra } from '@/data/eras'
import { interpolate } from '../util/interpolate'
import type { Rng } from '../util/rng'

// Team Settings for new franchises. Applied once, when a franchise is initialized; an owner's
// later settings are never overwritten. Values come from data/teamSettings.ts (provisional).

export function baselineTeamSettings(year: number): TeamSettings {
  const d = TEAM_SETTINGS_DEFAULTS
  return {
    allocation: { ...d.allocation },
    offensivePhilosophy: Math.round(interpolate(PHILOSOPHY_ANCHORS, year)),
    defensivePhilosophy: Math.round(interpolate(PHILOSOPHY_ANCHORS, year)),
    winNowVsFuture: d.winNowVsFuture,
    depthVsStarPower: d.depthVsStarPower,
    coachingSupportBudget: Math.round(interpolate(BUDGET_ANCHORS.coachingSupportBudget, year)),
    scoutingBudget: Math.round(interpolate(BUDGET_ANCHORS.scoutingBudget, year)),
  }
}

const clamp = (v: number) => Math.min(100, Math.max(0, Math.round(v)))

/** AI franchises vary around the defaults so organizations have recognizable identities. Allocation keeps its 100 total. */
export function aiTeamSettings(base: TeamSettings, rng: Rng): TeamSettings {
  const sd = AI_SETTINGS_SPREAD
  const vary = (v: number, spread: number) => clamp(rng.normal(v, spread))
  const offense = vary(base.allocation.offense, sd.offenseShare)
  const specialTeams = Math.min(100 - offense, vary(base.allocation.specialTeams, sd.specialTeamsShare))
  return {
    allocation: { offense, defense: 100 - offense - specialTeams, specialTeams },
    offensivePhilosophy: vary(base.offensivePhilosophy, sd.philosophy),
    defensivePhilosophy: vary(base.defensivePhilosophy, sd.philosophy),
    winNowVsFuture: vary(base.winNowVsFuture, sd.preference),
    depthVsStarPower: vary(base.depthVsStarPower, sd.preference),
    coachingSupportBudget: vary(base.coachingSupportBudget, sd.budget),
    scoutingBudget: vary(base.scoutingBudget, sd.budget),
  }
}

// ---- League type (Jeff, Dec 14) ----

/** Did this game continue an existing league? Older saves: a takeover era's start did. */
export const isExistingLeague = (s: Pick<GameState, 'league'>): boolean => s.league.established ?? !!getEra(s.league.foundedYear).takeover

/** The era's established-league setup, when this game continued an existing league and the era has one. */
export const takeoverSetupOf = (s: Pick<GameState, 'league'>) => (isExistingLeague(s) ? getEra(s.league.foundedYear).takeover : undefined)
