import type { GameState, RuleEnactment, RuleId, RuleValue } from '@/types/game'
import type { NewsItem } from '@/types/events'
import { templateOf } from './effects'
import { proposalTitle } from './proposals'
import { getRule } from './rules'
import { effectiveYear, formatRuleValue, proposedRules, validatePending } from './validate'
import { phaseKey } from '../events/engine'
import { resizeRosterTemplate } from '../league/universe/rosterTemplate'
import { addLostTrust, applyRuleLeverage } from '../labor/conditions'

// Changing League Rules (Rules & Innovations §4-5). The commissioner edits pending values at any
// time; nothing changes until the New Year phase ends, when the whole batch is validated and enacted.

/** Set a rule's pending value. Setting it back to the enacted value cancels the change. */
export function setPendingRule(s: GameState, ruleId: RuleId, value: RuleValue): GameState {
  getRule(ruleId) // unknown ids throw
  const rest = s.rules.pending.filter((p) => p.ruleId !== ruleId)
  const pending = value === s.rules.enacted[ruleId] ? rest : [...rest, { ruleId, value }]
  return { ...s, rules: { ...s.rules, pending } }
}

export function cancelPendingRule(s: GameState, ruleId: RuleId): GameState {
  return { ...s, rules: { ...s.rules, pending: s.rules.pending.filter((p) => p.ruleId !== ruleId) } }
}

export function clearPendingRules(s: GameState): GameState {
  return s.rules.pending.length ? { ...s, rules: { ...s.rules, pending: [] } } : s
}

/**
 * The end of the New Year phase (first exit step, before the schedule, the year's budgets and the
 * market read the rules): enact the pending batch, once a year (Jeff, Dec 30). If something has become invalid since it was set (a franchise
 * folded, say), those changes are dropped until the rest validate, and the news says so.
 */
export function enactPendingRules(s: GameState): GameState {
  if (!s.rules.pending.length) return s
  let pending = s.rules.pending
  const dropped = new Set<RuleId>()
  for (;;) {
    const issues = validatePending(s, pending)
    if (!issues.length) break
    const bad = new Set(issues.map((i) => i.ruleId))
    const next = pending.filter((p) => !bad.has(p.ruleId))
    for (const p of pending) if (bad.has(p.ruleId)) dropped.add(p.ruleId)
    // An issue on a rule that isn't pending (a bound broken by another change) drops the whole batch.
    if (next.length === pending.length) {
      pending.forEach((p) => dropped.add(p.ruleId))
      pending = []
      break
    }
    pending = next
  }

  const year = s.clock.leagueYear
  const enactments: RuleEnactment[] = pending.map((p) => ({
    leagueYear: year,
    ruleId: p.ruleId,
    from: s.rules.enacted[p.ruleId] ?? null,
    to: p.value,
    ...(p.proposalIds?.length ? { proposalIds: p.proposalIds } : {}),
  }))
  let next: GameState = {
    ...s,
    rules: { ...s.rules, enacted: proposedRules(s.rules.enacted, pending), pending: [], history: [...s.rules.history, ...enactments] },
  }
  if (enactments.some((e) => e.ruleId === 'MAX_ROSTER_SIZE')) next = resizeRosterTemplate(next)
  next = applyRuleLeverage(s, addLostTrust(s, next, enactments))
  return reportEnactments(next, enactments, [...dropped])
}

function reportEnactments(s: GameState, enacted: RuleEnactment[], dropped: RuleId[]): GameState {
  if (!enacted.length && !dropped.length) return s
  // Ratings that only move through proposals are hidden: name the proposals instead.
  const proposals = (e: RuleEnactment) => (getRule(e.ruleId).control === 'direct' ? [] : (e.proposalIds ?? []).map(templateOf).filter((t) => !!t).map(proposalTitle))
  const titles = new Set(enacted.flatMap(proposals))
  const values = enacted.filter((e) => !proposals(e).length)
  const lines = [...[...titles].map((t) => `${t}.`), ...values.map((e) => {
    const def = getRule(e.ruleId)
    return `${def.name}: ${formatRuleValue(def, e.from)} to ${formatRuleValue(def, e.to)}.`
  })]
  const single = titles.size + values.length === 1 ? ([...titles][0] ?? getRule(values[0]!.ruleId).name) : null
  if (dropped.length) lines.push(`Not enacted (no longer valid): ${dropped.map((id) => getRule(id).name).join(', ')}.`)
  const item: NewsItem = {
    id: `news-rules-${s.clock.leagueYear}`,
    headline: single ? `New Rule: ${single}` : `New Rules Take Effect for ${s.clock.leagueYear}`,
    description: lines.join(' '),
    category: 'league',
    year: s.clock.leagueYear,
    phase: s.clock.phase,
    date: s.clock.date,
    display: 'breaking',
    presentedIn: phaseKey(s.clock.leagueYear, s.clock.phase),
    relevance: 90,
  }
  return { ...s, events: { ...s.events, news: [item, ...s.events.news] } }
}

export { effectiveYear }
