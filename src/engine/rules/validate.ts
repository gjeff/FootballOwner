import { RULE_CATALOG } from '@/data/rules/catalog'
import type { PendingRuleChange, Phase, RuleEnactment, RuleId, RuleValue } from '@/types/game'
import type { NumberRule, RuleDefinition } from '@/types/rules'
import { templateOf } from './effects'
import { getRule, isActive, isOptionAvailable, resolveBound, type RulesView } from './rules'
import { divisionCount } from '../league/alignment'

// Validating pending rule changes (Rules & Innovations §4): the whole pending configuration is
// checked together against the enacted rules, never one edit in isolation. Changes take effect
// together as the New Year phase ends (`effectiveYear`).

export interface RuleIssue {
  ruleId: RuleId
  message: string
}

/** What validation needs beyond the rules: the year changes would take effect. */
export type ValidationView = RulesView & {
  rules: RulesView['rules'] & { history: RuleEnactment[]; pending?: PendingRuleChange[] }
  clock: { leagueYear: number; phase?: Phase }
}

const EPS = 1e-6
const isMultiple = (delta: number, step: number) => Math.abs(delta / step - Math.round(delta / step)) < EPS

/** Enacted values with the pending changes applied: the configuration once they are enacted. */
export function proposedRules(enacted: Record<RuleId, RuleValue>, pending: PendingRuleChange[]): Record<RuleId, RuleValue> {
  const next = { ...enacted }
  for (const p of pending) next[p.ruleId] = p.value
  return next
}

/**
 * The League Year pending changes take effect (Jeff, Dec 30). They are enacted when the New Year
 * phase ends, so what is decided during it counts this year; anything later waits for next year's.
 */
export const effectiveYear = (s: { clock: { leagueYear: number; phase?: Phase } }) => s.clock.leagueYear + (s.clock.phase === 'StartOfLeagueYear' ? 0 : 1)

/** Whether the owner sets this rule directly; composite and proposal-driven rules move only through proposals. */
export const isDirectlyEditable = (def: RuleDefinition) => def.control === 'direct'

/**
 * SCHEDULE_BALANCE's group options name the group that applies (Schedule Generation review §10):
 * conferences when there are two, else divisions. Catalog ids don't change.
 */
function groupOptionLabel(v: string, config?: Record<RuleId, RuleValue>): string {
  const structure = config?.DIVISION_STRUCTURE
  const group = structure === 'Conferences' || structure === 'Conferences & Divisions' ? 'Conference' : structure === 'Divisions' ? 'Division' : 'Conference/Division'
  return v === 'Group Exclusive' ? `${group} Only` : v === 'Group Focused' ? `${group} Focused` : v
}

/** Formats a value in the rule's own terms, for messages and the screen; `config` names group options. */
export function formatRuleValue(def: RuleDefinition, v: RuleValue | undefined, config?: Record<RuleId, RuleValue>): string {
  if (v === null || v === undefined) return def.kind === 'number' ? (def.noneLabel ?? 'None') : 'None'
  if (typeof v === 'boolean') return v ? 'Yes' : 'No'
  if (typeof v === 'string') return def.id === 'SCHEDULE_BALANCE' ? groupOptionLabel(v, config) : v
  const n = Number.isInteger(v) ? String(v) : v.toFixed(1)
  if (def.kind !== 'number') return n
  if (def.unit === '%' || def.unit.startsWith('%')) return `${n}${def.unit}`
  if (def.unit.startsWith('x ')) return `${n}${def.unit}`
  if (def.unit === 'level') return `Level ${n}`
  // '1 point', '1 official': singular unit for one.
  return `${n} ${v === 1 && def.unit.endsWith('s') ? def.unit.slice(0, -1) : def.unit}`
}

/** Bounds of a number rule in the given configuration. */
export function numberBounds(s: RulesView, def: NumberRule, config = s.rules.enacted) {
  return { min: resolveBound(s, def.min, config), max: resolveBound(s, def.max, config) }
}

/**
 * Reversal windows (Rules §4): a change to a window rule locks the whole rule for the window;
 * a transition window only stops undoing that transition. Returns the year it frees up, or null.
 */
function lockedUntil(s: ValidationView, def: RuleDefinition, to: RuleValue, year: number): number | null {
  if (def.reversal.kind !== 'window') return null
  if (def.reversal.scope === 'proposal') return proposalLockedUntil(s, def, to, year)
  const last = [...s.rules.history].reverse().find((h) => h.ruleId === def.id && !h.viaStrikePackage)
  if (!last) return null
  const frees = last.leagueYear + def.reversal.years
  if (frees <= year) return null
  if (def.reversal.scope === 'rule') return frees
  return to === last.from ? frees : null
}

/**
 * Per-proposal windows (Rules §4): an adopted proposal can't be undone within its window. A
 * change that moves the rule back against a recent proposal is blocked; one that goes further
 * the same way is not. The whole composite property is never locked.
 */
function proposalLockedUntil(s: ValidationView, def: RuleDefinition, to: RuleValue, year: number): number | null {
  if (def.reversal.kind !== 'window') return null
  const from = s.rules.enacted[def.id]
  const years = def.reversal.years
  const reverses = (h: RuleEnactment) =>
    typeof h.to === 'number' && typeof h.from === 'number' && typeof to === 'number' && typeof from === 'number'
      ? Math.sign(to - from) === -Math.sign(h.to - h.from) && to !== from
      : to === h.from
  const frees = s.rules.history
    .filter((h) => h.ruleId === def.id && h.proposalIds?.length && h.leagueYear + years > year && reverses(h))
    .map((h) => h.leagueYear + years)
  return frees.length ? Math.max(...frees) : null
}

/** The biggest single step an accepted proposal in this change makes: a proposal as written is one change, whatever the yearly limit. */
function largestStep(change: PendingRuleChange): number {
  return Math.max(0, ...(change.proposalIds ?? []).map((id) => Math.abs(templateOf(id)?.changes.reduce((t, c) => t + (c.ruleId === change.ruleId && 'delta' in c ? c.delta : 0), 0) ?? 0)))
}

function checkChange(s: ValidationView, change: PendingRuleChange, config: Record<RuleId, RuleValue>, strike = false, founding = false): string[] {
  const def = getRule(change.ruleId)
  // A new league's starting rulebook (Jeff, Dec 14) is set from scratch: no yearly limits, windows
  // or steps from a previous value, only what's possible at all.
  const from = founding ? undefined : s.rules.enacted[def.id]
  const v = change.value
  const out: string[] = []
  if (!isDirectlyEditable(def) && !change.proposalIds?.length) out.push('Changes only through proposals.')
  // Prerequisites are judged on the configuration being enacted, so a parent switched on in the
  // same batch counts.
  if (!isActive(s, def.id, config)) out.push('Its prerequisites are not met.')
  const frees = strike || founding ? null : lockedUntil(s, def, v, effectiveYear(s))
  if (frees !== null) out.push(`Can't be changed again until ${frees}.`)

  if (def.kind === 'boolean' && typeof v !== 'boolean') out.push('Must be yes or no.')
  if (def.kind === 'options') {
    if (typeof v !== 'string' || !def.options.includes(v)) out.push('Not one of its options.')
    else if (!isOptionAvailable(s, def.id, v, config)) out.push(`${v} isn't available yet.`)
  }
  if (def.kind === 'number') {
    if (v === null) {
      if (!def.noneLabel) out.push("Can't be switched off.")
    } else if (typeof v !== 'number' || !Number.isFinite(v)) {
      out.push('Must be a number.')
    } else {
      // Switching a rule on from its off state is one change: any valid value.
      if (founding) {
        const { min } = numberBounds(s, def, config)
        if (!isMultiple(v - min, def.step)) out.push(`Set in steps of ${formatRuleValue(def, def.step)}.`)
      } else if (typeof from === 'number') {
        if (!isMultiple(v - from, def.step)) out.push(`Changes in steps of ${formatRuleValue(def, def.step)}.`)
        // Introducing something from nothing (timeouts, the two-point try) by proposal is one change.
        const introduced = from === 0 && !!change.proposalIds?.length
        if (!strike && !introduced && def.annualLimit !== null && Math.abs(v - from) > Math.max(def.annualLimit, largestStep(change)) + EPS) {
          out.push(`Can change by at most ${formatRuleValue(def, def.annualLimit)} a year.`)
        }
      }
    }
  }
  return out
}

/** Every number rule in force must still fit its bounds in the new configuration. */
function checkBounds(s: ValidationView, config: Record<RuleId, RuleValue>, pendingIds: Set<RuleId>): RuleIssue[] {
  const issues: RuleIssue[] = []
  for (const def of RULE_CATALOG) {
    if (def.kind !== 'number' || !isActive(s, def.id, config)) continue
    const v = config[def.id]
    if (typeof v !== 'number') continue
    const { min, max } = numberBounds(s, def, config)
    if (v < min - EPS || v > max + EPS) {
      const range = `${formatRuleValue(def, min)} to ${formatRuleValue(def, max)}`
      issues.push({
        ruleId: def.id,
        message: pendingIds.has(def.id) ? `Must be from ${range}.` : `Must be from ${range} with the other changes; change it too.`,
      })
    }
  }
  return issues
}

/** Checks between rules that bounds alone don't express (Rules §4). */
function checkCombinations(s: ValidationView, config: Record<RuleId, RuleValue>): RuleIssue[] {
  const issues: RuleIssue[] = []
  // Schedule & Championship (Schedule Generation §15; a structure too big for the league is an
  // unavailable option): with conferences the playoff field splits evenly, at least two a
  // conference, and the field holds every division winner.
  const teams = s.franchises?.length ?? 0
  const structure = typeof config.DIVISION_STRUCTURE === 'string' ? config.DIVISION_STRUCTURE : 'Single League'
  const conferences = structure === 'Conferences' || structure === 'Conferences & Divisions'
  const field = config.PLAYOFF_TEAMS
  if (typeof field === 'number' && isActive(s, 'PLAYOFF_TEAMS', config)) {
    if (conferences && (field % 2 || field < 4)) issues.push({ ruleId: 'PLAYOFF_TEAMS', message: 'With conferences the playoff field must be even, at least 4.' })
    const divisions = structure === 'Divisions' || structure === 'Conferences & Divisions'
    if (teams && divisions) {
      const perPool = conferences ? Math.floor(field / 2) : field
      const winners = divisionCount(conferences ? Math.floor(teams / 2) : teams)
      if (perPool < winners) issues.push({ ruleId: 'PLAYOFF_TEAMS', message: `The playoff field must hold every division winner (${conferences ? `${winners} a conference` : winners}).` })
    }
  }
  const floor = config.SALARY_FLOOR
  const cap = config.SALARY_CAP
  if (typeof floor === 'number' && typeof cap === 'number' && floor > cap) {
    issues.push({ ruleId: 'SALARY_FLOOR', message: 'The salary floor must not be above the salary cap.' })
  }
  // Minimum salary against maximum salary and the cap need salary references to compare
  // (different units); checked once contracts exist.
  return issues
}

/**
 * All problems with the pending changes, taken together. Empty: they can be enacted.
 * `strike`: a concession package during a strike (Rules §6), which may pass annual limits and
 * reversal windows but never bounds, steps, options or prerequisites.
 */
export function validatePending(s: ValidationView, pending = s.rules.pending ?? [], opts: { strike?: boolean; founding?: boolean } = {}): RuleIssue[] {
  const config = proposedRules(s.rules.enacted, pending)
  const issues: RuleIssue[] = []
  for (const change of pending) {
    for (const message of checkChange(s, change, config, opts.strike, opts.founding)) issues.push({ ruleId: change.ruleId, message })
  }
  const seen = new Set(issues.map((i) => `${i.ruleId}|${i.message}`))
  for (const i of [...checkBounds(s, config, new Set(pending.map((p) => p.ruleId))), ...checkCombinations(s, config)]) {
    if (!seen.has(`${i.ruleId}|${i.message}`)) issues.push(i)
  }
  return issues
}
