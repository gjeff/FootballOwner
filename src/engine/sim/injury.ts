import { RETIREMENT_RISK } from '@/data/sim'
import type { GameplayBaselines } from '@/data/gameplayBaselines'
import type { Severity } from './types'

// Forced-retirement risk after a serious or major injury (RETIREMENT_RISK, TRIAL). Shared by
// game injuries (engine) and practice injuries (Game Week preparation).

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export function injuryRetirementRisk(
  p: { age: number; declineAge: number; durability: number },
  severity: Severity,
  b: Pick<GameplayBaselines, 'CAREER_ENDING_INJURY_RATE'>,
  careerAttractiveness: number,
): number {
  if (severity !== 'serious' && severity !== 'major') return 0
  const R = RETIREMENT_RISK
  const [lo, hi] = R.factorLimits
  const base = b.CAREER_ENDING_INJURY_RATE * (severity === 'serious' ? R.seriousShare : 1)
  const age = clamp(1 + R.perYearPastDecline * (p.age - p.declineAge), R.ageFactor[0], R.ageFactor[1])
  const durability = clamp(2 ** ((50 - p.durability) / R.durabilityHalving), lo, hi)
  const worth = clamp(2 ** ((50 - careerAttractiveness) / R.attractivenessHalving), lo, hi)
  return Math.min(R.max, base * age * durability * worth)
}
