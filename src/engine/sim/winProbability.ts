import { STRENGTH_POINTS_PER_TD, WP_SIGMA_TDS } from '@/data/sim'
import type { SimRules } from './types'

// Simplified win probability (§13): pregame strength, score, remaining time, possession value
// and expected scoring under the active rules. Temporary only: used for drama, highlights and
// upset/comeback candidate news; no permanent trajectory is kept.

function phi(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z))
  const d = 0.3989423 * Math.exp((-z * z) / 2)
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))))
  return z > 0 ? 1 - p : p
}

export interface WpState {
  /** Home minus away. */
  margin: number
  /** Share of regulation left, 0-1. */
  fractionLeft: number
  /** Home minus away pregame capability (rating points). */
  strengthEdge: number
  /** Expected points of the current possession, signed toward home. */
  possessionValue: number
}

/** Home team's chance of winning (ties split). */
export function winProbability(r: SimRules, s: WpState): number {
  const td = r.points.touchdown
  const sigma = WP_SIGMA_TDS * td
  const drift = (s.strengthEdge / STRENGTH_POINTS_PER_TD) * td * s.fractionLeft
  const spread = sigma * Math.sqrt(Math.max(0, s.fractionLeft)) + 0.02 * sigma
  return phi((s.margin + s.possessionValue + drift) / spread)
}
