import { PROPOSAL_TEMPLATES } from '@/data/rules/proposals'
import { PROPONENTS, PROPOSALS } from '@/data/rules/proposalSettings'
import type { NewsItem } from '@/types/events'
import type { GameState, PendingRuleChange, RuleId, RuleProposal, RuleValue } from '@/types/game'
import type { ProposalTemplate } from '@/types/rules'
import { phaseKey } from '../events/engine'
import { createRng } from '../util/rng'
import { getRule } from './rules'
import { formatRuleValue, proposedRules, validatePending } from './validate'

// Rule proposals (Draft 13 §8): about three a year, spread through the season, from the
// catalog's Rule Proposals sheet. A proposal shows who backs it, the current and proposed
// values and what the rule affects; no hidden quality label, no forecast. The commissioner can
// accept (it joins the pending changes for next March 1), reject or leave it. Proposals never
// interrupt advancement. Rules that change only through proposals change here.

const BY_ID = new Map(PROPOSAL_TEMPLATES.map((t) => [t.id, t]))
export const getProposalTemplate = (id: string) => BY_ID.get(id)

/** The concrete values a template would set, against the given configuration; null if it can't apply. */
export function resolveChanges(t: ProposalTemplate, config: Record<RuleId, RuleValue>): { ruleId: RuleId; value: RuleValue }[] | null {
  const out: { ruleId: RuleId; value: RuleValue }[] = []
  for (const c of t.changes) {
    const def = getRule(c.ruleId)
    const current = config[c.ruleId]
    let value: RuleValue
    if ('set' in c) value = c.set
    else if (typeof current !== 'number') return null
    else if ('delta' in c) value = current + c.delta
    else {
      if (current === c.target) return null
      const step = def.kind === 'number' ? (def.annualLimit ?? Math.abs(c.target - current)) : 1
      value = current + Math.sign(c.target - current) * Math.min(step, Math.abs(c.target - current))
    }
    if (value === current) return null
    out.push({ ruleId: c.ruleId, value })
  }
  return out
}

/** The pending batch with a proposal's changes added on top (several proposals can add to one rule). */
export function withProposal(s: GameState, proposalId: string, changes: { ruleId: RuleId; value: RuleValue }[]): PendingRuleChange[] {
  const pending = [...s.rules.pending]
  for (const c of changes) {
    const i = pending.findIndex((p) => p.ruleId === c.ruleId)
    const ids = [...(i >= 0 ? (pending[i]!.proposalIds ?? []) : []), proposalId]
    const entry = { ruleId: c.ruleId, value: c.value, proposalIds: ids }
    if (i >= 0) pending[i] = entry
    else pending.push(entry)
  }
  return pending
}

/** Whether a template could be offered now: gates met, not open or cooling down, and valid next March 1. */
export function isOfferable(s: GameState, t: ProposalTemplate): boolean {
  if (!t.requires.every((r) => s.events.completed[r.event])) return false
  if ((s.rules.cooldowns[t.id] ?? 0) > s.clock.leagueYear) return false
  if (s.rules.proposals.some((p) => p.templateId === t.id)) return false
  const changes = resolveChanges(t, proposedRules(s.rules.enacted, s.rules.pending))
  if (!changes) return false
  const ids = new Set(changes.map((c) => c.ruleId))
  return !validatePending(s, withProposal(s, t.id, changes)).some((i) => ids.has(i.ruleId))
}

function weight(s: GameState, t: ProposalTemplate): number {
  if (s.options.events !== 'real' || t.historicalYear === null) return 1
  const { near, nearYears, after, before } = PROPOSALS.historical
  const gap = s.clock.leagueYear - t.historicalYear
  return Math.abs(gap) <= nearYears ? near : gap > 0 ? after : before
}

function describeChanges(changes: { ruleId: RuleId; value: RuleValue }[], config: Record<RuleId, RuleValue>): string {
  return changes
    .map((c) => {
      const d = getRule(c.ruleId)
      return `${d.name}: ${formatRuleValue(d, config[c.ruleId])} to ${formatRuleValue(d, c.value)}`
    })
    .join('; ')
}

/** Offer one proposal, if any can be offered. */
export function offerProposal(s: GameState, rng = createRng(s.rngState)): GameState {
  const candidates = PROPOSAL_TEMPLATES.filter((t) => isOfferable(s, t))
  const weights = candidates.map((t) => weight(s, t))
  const total = weights.reduce((a, b) => a + b, 0)
  if (!total) return { ...s, rngState: rng.state() }
  let pick = rng.next() * total
  const t = candidates.find((_, i) => (pick -= weights[i]!) < 0) ?? candidates.at(-1)!
  const config = proposedRules(s.rules.enacted, s.rules.pending)
  const changes = resolveChanges(t, config)!
  const category = getRule(changes[0]!.ruleId).category
  const proponent = rng.pick(PROPONENTS[category] ?? ['Sportswriters'])
  const id = `proposal-${s.clock.leagueYear}-${s.rules.history.length}-${s.rules.proposals.length}-${t.id}`
  const news: NewsItem = {
    id: `news-${id}`,
    headline: `${proponent} Propose: ${t.title}`,
    description: `${describeChanges(changes, config)}.`,
    consequence: 'The commissioner can accept or reject it on the League Rules screen. Accepted changes take effect next March 1.',
    category: 'league',
    kind: 'RULE_PROPOSAL',
    link: { route: 'league-rules', label: 'League Rules' },
    tone: 'development',
    year: s.clock.leagueYear,
    phase: s.clock.phase,
    date: s.clock.date,
    display: 'normal',
    presentedIn: phaseKey(s.clock.leagueYear, s.clock.phase),
    relevance: 60,
  }
  const proposal: RuleProposal = { id, templateId: t.id, proponent, changes, offeredOn: s.clock.date, newsId: news.id }
  return {
    ...s,
    rngState: rng.state(),
    rules: { ...s.rules, proposals: [...s.rules.proposals, proposal] },
    events: { ...s.events, news: [news, ...s.events.news] },
  }
}

/** Share of the League Year this phase covers, from the calendar. */
function phaseShare(s: GameState): number {
  const phases = s.yearPlan?.phases
  const p = phases?.[s.clock.phase]
  if (!phases || !p || p.skipped) return 0
  // A phase runs until the next one starts; the last runs to the end of February.
  const later = Object.values(phases).filter((x) => !x.skipped && x.start > p.start).map((x) => Date.parse(x.start))
  const end = later.length ? Math.min(...later) : Date.parse(p.start) + 86_400_000
  return Math.max(0, (end - Date.parse(p.start)) / 86_400_000) / 365
}

/**
 * After each phase: maybe offer a proposal, so about PROPOSALS.perYear arrive through the year.
 * Proposals left unanswered for PROPOSALS.lapseYears lapse, and ones no longer valid are dropped.
 */
export function offerRuleProposals(s: GameState): GameState {
  s = tidyProposals(s)
  const rng = createRng(s.rngState)
  let expected = PROPOSALS.perYear * phaseShare(s)
  let next: GameState = { ...s, rngState: rng.state() }
  while (expected > 0 && next.rules.proposals.length < PROPOSALS.maxOpen) {
    if (rng.next() >= Math.min(1, expected)) break
    next = offerProposal(next, rng)
    expected -= 1
  }
  return { ...next, rngState: rng.state() }
}

/** Drop proposals that have lapsed or no longer apply (already enacted, now invalid). */
export function tidyProposals(s: GameState): GameState {
  const year = s.clock.leagueYear
  const config = proposedRules(s.rules.enacted, s.rules.pending)
  const cooldowns = { ...s.rules.cooldowns }
  const keep = s.rules.proposals.filter((p) => {
    const lapsed = year - Number(p.offeredOn.slice(0, 4)) >= PROPOSALS.lapseYears
    const stillApplies = p.changes.some((c) => config[c.ruleId] !== c.value)
    if (!lapsed && stillApplies) return true
    cooldowns[p.templateId] = year + PROPOSALS.cooldownYears
    return false
  })
  return keep.length === s.rules.proposals.length ? s : { ...s, rules: { ...s.rules, proposals: keep, cooldowns } }
}

/** Accept: its changes join the pending batch (re-resolved against what's already pending). */
export function acceptProposal(s: GameState, proposalId: string): GameState {
  const p = s.rules.proposals.find((x) => x.id === proposalId)
  const t = p && getProposalTemplate(p.templateId)
  if (!p || !t) return s
  const changes = resolveChanges(t, proposedRules(s.rules.enacted, s.rules.pending)) ?? p.changes
  return {
    ...s,
    rules: { ...s.rules, pending: withProposal(s, p.id, changes), proposals: s.rules.proposals.filter((x) => x.id !== proposalId) },
  }
}

/** Reject: gone for now; it may come back after the cooldown (Draft 14: rejected proposals remain available). */
export function rejectProposal(s: GameState, proposalId: string): GameState {
  const p = s.rules.proposals.find((x) => x.id === proposalId)
  if (!p) return s
  return {
    ...s,
    rules: {
      ...s.rules,
      proposals: s.rules.proposals.filter((x) => x.id !== proposalId),
      cooldowns: { ...s.rules.cooldowns, [p.templateId]: s.clock.leagueYear + PROPOSALS.cooldownYears },
    },
  }
}
