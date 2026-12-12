import { FATIGUE_PERFORMANCE, FATIGUE_INJURY, ACCUMULATED_WEIGHT, STAGE_WEIGHTS, SACK_SECURITY_WEIGHTS } from '@/data/sim'
import type { PlayerAttributes } from '@/types/people'

// Four layers (§2): actual attributes -> internal stage capabilities -> effective capability
// after condition -> weighted realized contribution. Stage capabilities are derived on the fly
// and never stored as attributes.

export type Stage = keyof typeof STAGE_WEIGHTS

export function weighted(a: PlayerAttributes, w: Partial<Record<keyof PlayerAttributes, number>>): number {
  let t = 0
  let n = 0
  for (const k in w) {
    const v = w[k as keyof PlayerAttributes]!
    t += a[k as keyof PlayerAttributes] * v
    n += v
  }
  return n ? t / n : 0
}

export const STAGES = Object.keys(STAGE_WEIGHTS) as Stage[]

/** All stage capabilities of a player, computed once per game. */
export function stageCapabilities(a: PlayerAttributes): Record<Stage | 'sackSecurity', number> {
  const out = {} as Record<Stage | 'sackSecurity', number>
  for (const s of STAGES) out[s] = weighted(a, STAGE_WEIGHTS[s])
  out.sackSecurity = weighted(a, SACK_SECURITY_WEIGHTS)
  return out
}

/** Combined fatigue 0-100 from short-term and accumulated (weights provisional, §5). */
export const combinedFatigue = (shortTerm: number, accumulated: number) => Math.min(100, shortTerm + ACCUMULATED_WEIGHT * accumulated)

/** Illustrative performance curve 1 - 0.5 (F/100)^2. */
export const fatigueFactor = (f: number) => 1 - FATIGUE_PERFORMANCE * (f / 100) ** 2

/** Illustrative injury multiplier 1 + 2 (F/100)^2. */
export const fatigueInjuryFactor = (f: number) => 1 + FATIGUE_INJURY * (f / 100) ** 2
