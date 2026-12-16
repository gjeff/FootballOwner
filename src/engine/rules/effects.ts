import { type GameplayBaselines } from '@/data/gameplayBaselines'
import {
  BASELINE_LIMITS, NEUTRAL_ADJUSTMENTS, OPTION_EFFECTS, RULE_EFFECTS, TEMPLATE_EFFECTS, type EffectSizes, type RuleAdjustments,
} from '@/data/rules/effects'
import { PROPOSAL_TEMPLATES } from '@/data/rules/proposals'
import { MASS_MOMENTUM_INJURY, RETURN_PROTECTION_YARDS } from '@/data/sim'
import type { GameState, RuleId } from '@/types/game'
import type { ProposalTemplate } from '@/types/rules'
import { simBaselines } from '../sim/rules'
import { getRule, isActive, startValue, type RulesView } from './rules'

// What the rules in force do to the football: the start year's Gameplay Baselines, moved by every
// rule that differs from that year's rulebook (data/rules/effects.ts).

export type EffectsView = RulesView & {
  rules: Pick<GameState['rules'], 'enacted' | 'history'>
  league: Pick<GameState['league'], 'foundedYear'>
}

const TEMPLATES = new Map(PROPOSAL_TEMPLATES.map((t) => [t.id, t]))

/** The template a proposal id (proposal-<year>-…-<template>) came from. */
export const templateOf = (proposalId: string): ProposalTemplate | undefined => TEMPLATES.get(proposalId.slice(proposalId.lastIndexOf('-') + 1))

/** The proposals adopted since the league began, oldest first. */
export const adoptedTemplates = (s: { rules: Pick<GameState['rules'], 'history'> }): ProposalTemplate[] =>
  s.rules.history.flatMap((h) => h.proposalIds ?? []).map(templateOf).filter((t): t is ProposalTemplate => !!t)

const deltaOn = (t: ProposalTemplate, ruleId: RuleId) => t.changes.reduce((sum, c) => sum + (c.ruleId === ruleId && 'delta' in c ? c.delta : 0), 0)

type Factors = Record<string, number>

/** The product of every rule's effect on each target, and the added commercial time. */
function factors(s: EffectsView): Factors {
  const out: Factors = {}
  const add = (sizes: EffectSizes, steps: number) => {
    for (const [target, size] of Object.entries(sizes) as [string, number][]) {
      if (target === 'commercialSeconds') out[target] = (out[target] ?? 0) + size * steps
      // Detection works on what is still missed.
      else if (target === 'OFFICIATING_DETECTION_RATE') out.missed = (out.missed ?? 1) * (1 - size) ** steps
      else out[target] = (out[target] ?? 1) * (1 + size) ** steps
    }
  }
  const special = adoptedTemplates(s).filter((t) => t.id in TEMPLATE_EFFECTS)
  for (const t of special) add(TEMPLATE_EFFECTS[t.id]!, 1)
  for (const [id, { step, sizes }] of Object.entries(RULE_EFFECTS)) {
    const from = startValue(getRule(id), s.league.foundedYear)
    const now = s.rules.enacted[id]
    if (typeof from !== 'number' || typeof now !== 'number' || !isActive(s, id)) continue
    const steps = (now - from - special.reduce((sum, t) => sum + deltaOn(t, id), 0)) / step
    if (steps) add(sizes, steps)
  }
  for (const [id, options] of Object.entries(OPTION_EFFECTS)) {
    const from = options[String(startValue(getRule(id), s.league.foundedYear))]
    const now = options[String(s.rules.enacted[id])]
    if (from === now || !isActive(s, id)) continue
    for (const [target, m] of Object.entries(now ?? {})) out[target] = (out[target] ?? 1) * m
    for (const [target, m] of Object.entries(from ?? {})) out[target] = (out[target] ?? 1) / m
  }
  return out
}

/** What rules move outside the baselines; in a league that has changed nothing, the start year's own levels. */
export function ruleAdjustments(s: EffectsView): RuleAdjustments {
  const f = factors(s)
  const out = { ...NEUTRAL_ADJUSTMENTS }
  for (const key of Object.keys(out) as (keyof RuleAdjustments)[]) if (f[key] !== undefined) out[key] = f[key]
  const start = (id: RuleId) => startValue(getRule(id), s.league.foundedYear) as number
  const M = MASS_MOMENTUM_INJURY
  const R = RETURN_PROTECTION_YARDS
  out.massInjury *= Math.max(0.3, 1 + (start('BLOCKING_FREEDOM') - M.reference) * M.perLevel)
  out.returnYards *= 1 + (start('RETURN_PROTECTION') - R.reference) * R.perLevel
  return out
}

/** The Gameplay Baselines in force: the start year's, moved by the rules changed since. */
export function effectiveBaselines(s: EffectsView): GameplayBaselines {
  const b = simBaselines(s.league.foundedYear)
  const f = factors(s)
  for (const key of Object.keys(b) as (keyof GameplayBaselines)[]) {
    if (key === 'INJURY_SEVERITY' || f[key] === undefined) continue
    // A baseline the start year already has past its limit stays where it is.
    const [lo, hi] = BASELINE_LIMITS[key] ?? [0, Infinity]
    b[key] = Math.min(Math.max(hi, b[key]), Math.max(Math.min(lo, b[key]), b[key] * f[key]))
  }
  if (f.missed !== undefined) {
    const [lo, hi] = BASELINE_LIMITS.OFFICIATING_DETECTION_RATE!
    b.OFFICIATING_DETECTION_RATE = Math.min(hi, Math.max(lo, 1 - (1 - b.OFFICIATING_DETECTION_RATE) * f.missed))
  }
  if (f.seriousShare !== undefined) {
    const [minor, moderate, serious, major] = b.INJURY_SEVERITY
    const was = serious + major
    const now = Math.min(0.9, was * f.seriousShare)
    const rest = (1 - now) / (minor + moderate)
    b.INJURY_SEVERITY = [minor * rest, moderate * rest, (serious * now) / was, (major * now) / was]
  }
  return b
}
