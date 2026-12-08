import type { FranchiseControls, LeagueControls, TeamSettings } from '@/types/game'
import type { Rng } from '../util/rng'

// STAND-IN league baselines. The design says defaults derive from the current league
// environment (rules, era, strategy). Until that environment exists, these are 1890-ish
// values: rushing-heavy football with no forward pass. Replace with derived baselines once
// rules (step 6) and gameplay baselines are in.

export function baselineTeamSettings(): TeamSettings {
  return {
    allocation: { offense: 50, defense: 40, specialTeams: 10 },
    offensivePhilosophy: 15,
    defensivePhilosophy: 15,
    winNowVsFuture: 50,
    depthVsStarPower: 50,
    coachingSupportBudget: 50,
    scoutingBudget: 50,
  }
}

/** 50 = the league norm for every control. */
export const baselineFranchiseControls = (): FranchiseControls => ({
  ticketPricing: 50,
  playerCompensation: 50,
  stadiumFacilities: 50,
  marketing: 50,
})

export const baselineLeagueControls = (): LeagueControls => ({ marketing: 50, footballEducation: 50 })

const clamp = (v: number) => Math.min(100, Math.max(0, Math.round(v)))

/**
 * AI franchises vary around the baseline so organizations have recognizable identities.
 * Spread is a placeholder. Allocation keeps its 100 total.
 */
export function aiTeamSettings(base: TeamSettings, rng: Rng): TeamSettings {
  const vary = (v: number, sd = 12) => clamp(rng.normal(v, sd))
  const offense = vary(base.allocation.offense, 8)
  const specialTeams = Math.min(100 - offense, vary(base.allocation.specialTeams, 3))
  return {
    allocation: { offense, defense: 100 - offense - specialTeams, specialTeams },
    offensivePhilosophy: vary(base.offensivePhilosophy, 8),
    defensivePhilosophy: vary(base.defensivePhilosophy, 8),
    winNowVsFuture: vary(base.winNowVsFuture),
    depthVsStarPower: vary(base.depthVsStarPower),
    coachingSupportBudget: vary(base.coachingSupportBudget),
    scoutingBudget: vary(base.scoutingBudget),
  }
}
