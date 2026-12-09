import { BARGAINING, LOST_TRUST, RULE_LABOR_EFFECTS } from '@/data/labor'
import type { GameState, RuleEnactment, RuleId } from '@/types/game'
import type { LaborState } from '@/types/league'
import { isActive, type RulesView } from '../rules/rules'

// Working conditions from the rulebook (Labor Relations §6.5, §13) and Lost Trust (Rules §6).
// Rules move Target Labor Relations, never current Labor Relations directly; taking back an
// enacted benefit also costs trust beyond its ordinary effect.

/** One rule's effect on working conditions in the given configuration (0 when not in force). */
export function ruleLaborEffect(s: RulesView, id: RuleId, enacted = s.rules.enacted): number {
  const f = RULE_LABOR_EFFECTS[id]
  if (!f || !isActive(s, id, enacted)) return 0
  return f(enacted[id] ?? null)
}

/** All employment rules' effect on working conditions, relative to the 1890 rulebook. */
export function ruleConditions(s: RulesView, enacted = s.rules.enacted): number {
  return Object.keys(RULE_LABOR_EFFECTS).reduce((t, id) => t + ruleLaborEffect(s, id, enacted), 0)
}

/** Points of Target Labor Relations lost to Lost Trust now. */
export const lostTrustPenalty = (labor: Pick<LaborState, 'lostTrust'>) => labor.lostTrust.persistent + labor.lostTrust.temporary

/**
 * After rules are enacted: every rule whose effect on working conditions went down adds Lost
 * Trust. Undoing a strike concession within LOST_TRUST.concessionYears costs more.
 */
export function addLostTrust(before: GameState, after: GameState, enactments: RuleEnactment[]): GameState {
  const lf = after.leagueFinances
  if (!lf) return after
  let drop = 0
  for (const e of enactments) {
    const was = ruleLaborEffect(before, e.ruleId)
    const now = ruleLaborEffect(after, e.ruleId)
    if (now >= was) continue
    const concession = before.rules.history.some(
      (h) => h.ruleId === e.ruleId && h.viaStrikePackage && after.clock.leagueYear - h.leagueYear < LOST_TRUST.concessionYears,
    )
    drop += (was - now) * (concession ? LOST_TRUST.concessionMultiplier : 1)
  }
  if (!drop) return after
  const t = lf.labor.lostTrust
  const lostTrust = {
    persistent: Math.round((t.persistent + drop * LOST_TRUST.persistentPerPoint) * 10) / 10,
    temporary: Math.round((t.temporary + drop * LOST_TRUST.temporaryPerPoint) * 10) / 10,
  }
  return { ...after, leagueFinances: { ...lf, labor: { ...lf.labor, lostTrust } } }
}

/** Start of League Year: the temporary part of Lost Trust fades. */
export function fadeLostTrust(labor: LaborState): LaborState {
  const temporary = Math.round(labor.lostTrust.temporary * (1 - LOST_TRUST.temporaryDecay) * 10) / 10
  return temporary === labor.lostTrust.temporary ? labor : { ...labor, lostTrust: { ...labor.lostTrust, temporary } }
}

// ---- Bargaining Power (§10.4-10.6) ----

/** Leverage the employment rules give players, relative to the 1890 rules. */
export function ruleLeverage(s: RulesView, enacted = s.rules.enacted): number {
  let total = 0
  for (const [id, table] of Object.entries(BARGAINING.rules)) {
    if (!isActive(s, id, enacted)) continue
    const v = enacted[id]
    if (id === 'DRAFT_FORMAT') total += v && v !== 'None' ? BARGAINING.draftPenalty : 0
    else total += table[String(v)] ?? 0
  }
  return total
}

/** After rules are enacted: the change in rule leverage moves Bargaining Power for good. */
export function applyRuleLeverage(before: GameState, after: GameState): GameState {
  const lf = after.leagueFinances
  if (!lf) return after
  const delta = ruleLeverage(after) - ruleLeverage(before)
  if (!delta) return after
  const bargainingPower = Math.min(100, Math.max(0, Math.round((lf.labor.bargainingPower + delta) * 10) / 10))
  return { ...after, leagueFinances: { ...lf, labor: { ...lf.labor, bargainingPower } } }
}

/** Start of League Year: a small drift from professionalization (§10.5). */
export function driftBargainingPower(labor: LaborState, payRatio: number): LaborState {
  const drift = BARGAINING.driftPerYear * Math.min(BARGAINING.maxPayRatio, Math.max(0, payRatio))
  const bargainingPower = Math.min(100, Math.round((labor.bargainingPower + drift) * 10) / 10)
  return bargainingPower === labor.bargainingPower ? labor : { ...labor, bargainingPower }
}
