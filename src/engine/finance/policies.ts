import { OWNER_ARCHETYPES, POLICY_NORMS } from '@/data/finance'
import type { GameState } from '@/types/game'
import { POLICY_KEYS, type FinancialPolicies, type OwnerArchetype } from '@/types/finance'
import { interpolate } from '../util/interpolate'
import type { Rng } from '../util/rng'

/** What the average owner does in a given year. The player starts here. */
export function policyNorms(year: number): FinancialPolicies {
  const out = {} as FinancialPolicies
  for (const k of POLICY_KEYS) out[k] = Math.round(interpolate(POLICY_NORMS[k], year))
  return out
}

/** Average of the AI owners' current settings: the dotted marker on each slider. */
export function leagueAveragePolicies(s: GameState): FinancialPolicies {
  const ai = Object.values(s.finances).filter((f) => f.owner !== null)
  if (!ai.length) return policyNorms(s.clock.leagueYear)
  const out = {} as FinancialPolicies
  for (const k of POLICY_KEYS) out[k] = Math.round(ai.reduce((t, f) => t + f.policies[k], 0) / ai.length)
  return out
}

export function pickArchetype(rng: Rng): OwnerArchetype {
  const entries = (Object.keys(OWNER_ARCHETYPES) as OwnerArchetype[]).map((k) => [k, OWNER_ARCHETYPES[k].weight] as const)
  return rng.pickWeighted(entries)
}

/** An AI owner's philosophies: the norm, shifted by temperament, with some personal spread. */
export function aiPolicies(year: number, archetype: OwnerArchetype, rng: Rng): FinancialPolicies {
  const norms = policyNorms(year)
  const a = OWNER_ARCHETYPES[archetype]
  const out = {} as FinancialPolicies
  for (const k of POLICY_KEYS) out[k] = rng.bell(norms[k] + a.offsets[k], a.spread, 0, 100)
  return out
}
