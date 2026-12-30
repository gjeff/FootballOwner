<script setup lang="ts">
import RuleAbout from '@/components/rules/RuleAbout.vue'
import { CHAMPIONSHIP_HISTORY, PLAYOFF_HISTORY, RULE_TEXT } from '@/data/rules/ruleText'
import MoneyRuleAbout from '@/components/rules/MoneyRuleAbout.vue'
import { MONEY_TEXT } from '@/data/rules/moneyText'
import HoldButton from '@/components/ui/HoldButton.vue'
import { computed, ref } from 'vue'
import { useGameStore } from '@/stores/game'
import ManagementFrame from '@/views/game/ManagementFrame.vue'
import CollapsibleSection from '@/components/ui/CollapsibleSection.vue'
import { provideAccordion } from '@/components/ui/accordion'
import { RULE_CATALOG } from '@/data/rules/catalog'
import { EVENT_CATALOG } from '@/data/events'
import { getRule, isActive, isOptionAvailable, meets } from '@/engine/rules/rules'
import { effectiveYear, formatRuleValue, isDirectlyEditable, numberBounds, proposedRules } from '@/engine/rules/validate'
import type { RuleId, RuleValue } from '@/types/game'
import type { NumberRule, RuleDefinition, RuleRequirement } from '@/types/rules'
import { getProposalTemplate, proposalTitle } from '@/engine/rules/proposals'
import { proposalImpact } from '@/engine/rules/impact'
import { voicesFor } from '@/engine/rules/voices'
import { templateOf } from '@/engine/rules/effects'
import { PROPOSAL_TEXT } from '@/data/rules/proposalText'
import ProposalDialog, { type ProposalView } from './ProposalDialog.vue'
import { canOfferPackage, packageIssues, packagePreview, strikeRules } from '@/engine/labor/strikes'
import type { PendingRuleChange } from '@/types/game'
import { formatDate } from '@/utils/format'

// League Rules (Rules & Innovations §8): collapsible categories with current and pending
// values, limits and why a rule is unavailable. Changes wait in a pending batch, validated
// together, and take effect when the New Year phase ends: this year's, while in it (Jeff, Dec 30). Proposals are a short list; each opens in a dialog with
// what it means and what it might change.

const game = useGameStore()
const s = computed(() => game.state!)
/** In the New Year phase, changes still count for the year just starting. */
const thisYear = computed(() => effectiveYear(s.value) === s.value.clock.leagueYear)
const pending = computed(() => new Map(s.value.rules.pending.map((p) => [p.ruleId, p.value])))
const config = computed(() => proposedRules(s.value.rules.enacted, s.value.rules.pending))
const issues = computed(() => game.ruleIssues)
const issuesFor = (id: RuleId) => issues.value.filter((i) => i.ruleId === id)

/** Rules the owner sees as values. The rest (composite and proposal-level rules such as
 *  Blocking freedom) are hidden attributes that only move through proposals. */
const visible = (d: RuleDefinition) => d.control === 'direct'

// Advanced options: only rules the owner can change now, plus any with a pending change or a
// problem to fix. A category with nothing left to show is dropped.
const showAdvanced = ref(issues.value.length > 0)
const categories = computed(() => {
  // Seeded in catalog order, so categories keep their order whatever is left in them.
  const by = new Map<string, RuleDefinition[]>(RULE_CATALOG.map((d) => [d.category, []]))
  for (const d of RULE_CATALOG) {
    if (editable(d) || pending.value.has(d.id) || issuesFor(d.id).length) by.get(d.category)!.push(d)
  }
  return [...by.entries()].filter(([, rules]) => rules.length).map(([name, rules]) => ({
    name,
    rules,
    pendingCount: rules.filter((r) => pending.value.has(r.id)).length,
    issueCount: rules.filter((r) => issuesFor(r.id).length).length,
  }))
})

provideAccordion()

// ---- Values and limits ----

const current = (d: RuleDefinition) => s.value.rules.enacted[d.id] ?? null
/** A number while its button is held: set (and saved) once it is let go. */
const held = ref<{ id: RuleId; value: RuleValue } | null>(null)
const shown = (d: RuleDefinition) => (held.value?.id === d.id ? held.value.value : pending.value.has(d.id) ? pending.value.get(d.id)! : current(d))
const fmt = (d: RuleDefinition, v: RuleValue | undefined) => formatRuleValue(d, v, config.value)

/** Can be set now: in force in the pending configuration, and set directly. */
const editable = (d: RuleDefinition) => isDirectlyEditable(d) && isActive(s.value, d.id, config.value)

/** The next value a stepper reaches, inside bounds and the annual limit from the enacted value. */
function stepTo(d: NumberRule, dir: 1 | -1): number | null {
  const v = shown(d)
  if (typeof v !== 'number') return null
  const from = current(d)
  const { min, max } = numberBounds(s.value, d, config.value)
  const next = Math.round((v + dir * d.step) * 1000) / 1000
  if (next < min - 1e-6 || next > max + 1e-6) return null
  if (typeof from === 'number' && d.annualLimit !== null && Math.abs(next - from) > d.annualLimit + 1e-6) return null
  return next
}

function limitsText(d: RuleDefinition): string {
  if (d.kind !== 'number') return d.kind === 'options' ? 'One change a year' : ''
  const { min, max } = numberBounds(s.value, d, config.value)
  const yearly = d.annualLimit === null ? 'no yearly limit' : `up to ${fmt(d, d.annualLimit)} a year`
  return `${fmt(d, min)} to ${fmt(d, max)}, ${yearly}`
}

const optionAvailable = (d: RuleDefinition, o: string) => isOptionAvailable(s.value, d.id, o, config.value)

/** While nobody has thought of a title game, or of a tournament: why that isn't as odd as it sounds. */
const titleNote = computed(() => {
  const d = getRule('CHAMPIONSHIP_FORMAT')
  if (!optionAvailable(d, 'Championship Game')) return CHAMPIONSHIP_HISTORY
  return optionAvailable(d, 'Playoff Tournament') ? null : PLAYOFF_HISTORY
})

/** For the Financial Rules' How it works: league money as set here. */
const sharingShown = computed(() => Number(shown(getRule('REVENUE_SHARING')) ?? 0))
const methodShown = computed(() => String(shown(getRule('DISTRIBUTION_METHOD')) ?? 'Equal'))
const openAbout = ref<Set<RuleId>>(new Set())

// ---- Why a rule is unavailable ----

const innovationName = (id: string) => EVENT_CATALOG.definitions.find((e) => e.id === id)?.headlines?.[0] ?? id
function requirementText(r: RuleRequirement): string {
  if ('future' in r) return 'Not available yet.'
  if ('event' in r) {
    const def = EVENT_CATALOG.definitions.find((e) => e.id === r.event)
    return def?.eventType === 'Innovation' ? `Needs: ${innovationName(r.event)}.` : 'Not discovered yet.'
  }
  const parent = getRule(r.rule)
  if (r.is !== undefined) return `Needs ${parent.name}: ${fmt(parent, r.is)}.`
  if (r.not !== undefined) return `Needs ${parent.name} other than ${fmt(parent, r.not)}.`
  return `Needs ${parent.name} of at least ${fmt(parent, r.atLeast)}.`
}
function whyUnavailable(d: RuleDefinition): string {
  if (!isDirectlyEditable(d)) return 'Changes through proposals.'
  const unmet = d.requires.filter((r) => !meets(s.value, r, config.value))
  return [...new Set(unmet.map(requirementText))].join(' ') || 'Its prerequisites are not met.'
}

// ---- Proposals ----

const proposals = computed<ProposalView[]>(() =>
  s.value.rules.proposals.map((p) => {
    const t = getProposalTemplate(p.templateId)
    const text = PROPOSAL_TEXT[p.templateId]
    const changes = p.changes.filter((c) => visible(getRule(c.ruleId))).map((c) => {
      const d = getRule(c.ruleId)
      return { id: c.ruleId, name: d.name, from: fmt(d, config.value[c.ruleId]), to: fmt(d, c.value) }
    })
    return {
      id: p.id, title: t ? proposalTitle(t) : p.templateId, proponent: p.proponent, changes, impact: proposalImpact(s.value, p),
      voices: p.voices ?? voicesFor(s.value, p.id, p.templateId),
      means: text?.means ?? '', today: text?.today ?? '', for: text?.for ?? '', against: text?.against ?? '', real: text?.real ?? null,
    }
  }),
)
/** The row's hint: the biggest thing it would change. */
const headlineImpact = (p: ProposalView) => (p.impact[0] ? `${p.impact[0][0]}: ${p.impact[0].slice(1).filter(Boolean).join(', ').toLowerCase()}` : 'Little effect on the field')
const openId = ref<string | null>(null)
const opened = computed(() => proposals.value.find((p) => p.id === openId.value) ?? null)
function answer(id: string, accept: boolean) {
  openId.value = null
  if (accept) game.acceptProposal(id)
  else game.rejectProposal(id)
}

// ---- Strike negotiation (Rules §6) ----
// The package is a draft on this screen only: editing or dropping it changes nothing until it
// is offered. Concessions pass the annual limits but not the bounds or prerequisites.

const strike = computed(() => s.value.leagueFinances?.labor.strike ?? null)
const draft = ref<Record<RuleId, RuleValue>>({})
const packageChanges = computed<PendingRuleChange[]>(() =>
  Object.entries(draft.value)
    .filter(([id, v]) => v !== s.value.rules.enacted[id])
    .map(([ruleId, value]) => ({ ruleId, value })),
)
const strikeDefs = computed(() => strikeRules().map((id) => getRule(id)).filter((d) => isActive(s.value, d.id)))
const packageValue = (d: RuleDefinition) => (d.id in draft.value ? draft.value[d.id]! : current(d))
const packageProblems = computed(() => packageIssues(s.value, packageChanges.value))
const preview = computed(() => packagePreview(s.value, packageChanges.value))
const offerResult = ref<string | null>(null)
function setPackage(d: RuleDefinition, v: RuleValue) {
  draft.value = { ...draft.value, [d.id]: v }
  offerResult.value = null
}
function packageStep(d: NumberRule, dir: 1 | -1): number | null {
  const v = packageValue(d)
  if (typeof v !== 'number') return null
  const { min, max } = numberBounds(s.value, d)
  const next = Math.round((v + dir * d.step) * 1000) / 1000
  return next < min - 1e-6 || next > max + 1e-6 ? null : next
}
async function offer() {
  const accepted = await game.offerStrikePackage(packageChanges.value)
  offerResult.value = accepted ? 'The players accepted. The changes are in force and the strike is over.' : 'The players rejected the offer. You can make another next week.'
  if (accepted) draft.value = {}
}

// ---- Edits ----

const set = (d: RuleDefinition, v: RuleValue) => game.setPendingRule(d.id, v)
let saving = false
async function setHeld() {
  // Tapped again while the last tap was being saved: the loop picks it up.
  if (saving) return
  saving = true
  try {
    while (held.value) {
      const h = held.value
      await game.setPendingRule(h.id, h.value)
      if (held.value === h) held.value = null
    }
  } finally {
    saving = false
  }
}
const pendingSummary = computed(() =>
  s.value.rules.pending.filter((p) => visible(getRule(p.ruleId))).map((p) => {
    const d = getRule(p.ruleId)
    return { id: p.ruleId, name: d.name, from: fmt(d, current(d)), to: fmt(d, p.value) }
  }),
)
/** Accepted proposals that move a hidden rating: listed by name, since there is no value to show. */
const pendingProposals = computed(() => [
  ...new Set(s.value.rules.pending.filter((p) => !visible(getRule(p.ruleId))).flatMap((p) => (p.proposalIds ?? []).map(templateOf)).filter((t) => !!t).map(proposalTitle)),
])
</script>

<template>
  <ManagementFrame screen="league-rules">
    <section v-if="strike" class="panel strike-panel">
      <h2>Strike negotiation</h2>
      <p class="hint">
        {{ strike.participants }} players on strike since {{ formatDate(strike.startedOn) }}, {{ strike.unpaidWeeks }} unpaid week{{ strike.unpaidWeeks === 1 ? '' : 's' }}.
        Offer concessions that take effect immediately, or wait for the players to return.
      </p>
      <p v-if="!strikeDefs.length" class="hint">No concessions are available yet: the pay rules a strike can change haven't been discovered.</p>
      <article v-for="d in strikeDefs" :key="d.id" class="rule">
        <header>
          <span class="name">{{ d.name }}</span>
          <span class="value">
            {{ fmt(d, current(d)) }}
            <template v-if="packageValue(d) !== current(d)"> → <strong>{{ fmt(d, packageValue(d)) }}</strong></template>
          </span>
        </header>
        <div v-if="d.kind === 'number'" class="controls">
          <template v-if="packageValue(d) !== null">
            <HoldButton class="small" :disabled="packageStep(d, -1) === null" :step="() => setPackage(d, packageStep(d, -1)!)">−</HoldButton>
            <span class="shown">{{ fmt(d, packageValue(d)) }}</span>
            <HoldButton class="small" :disabled="packageStep(d, 1) === null" :step="() => setPackage(d, packageStep(d, 1)!)">+</HoldButton>
            <button v-if="d.noneLabel" class="btn small" @click="setPackage(d, null)">{{ d.noneLabel }}</button>
          </template>
          <button v-else class="btn small" @click="setPackage(d, (d.defaultValue as number) ?? numberBounds(s, d).min)">Introduce</button>
        </div>
      </article>
      <template v-if="packageChanges.length">
        <p class="hint">Target labor relations: {{ preview.before }} → <strong>{{ preview.after }}</strong></p>
        <ul v-if="packageProblems.length" class="issues">
          <li v-for="(i, n) in packageProblems" :key="n">{{ getRule(i.ruleId).name }}: {{ i.message }}</li>
        </ul>
      </template>
      <div class="choices">
        <button class="btn" :disabled="!packageChanges.length || !!packageProblems.length || !canOfferPackage(s)" @click="offer">Offer to Players</button>
        <button v-if="packageChanges.length" class="btn" @click="draft = {}">Clear</button>
      </div>
      <p v-if="offerResult" class="hint">{{ offerResult }}</p>
      <p v-else-if="!canOfferPackage(s)" class="hint">You've made an offer this week. You can make another next week.</p>
    </section>

    <section v-if="pendingSummary.length || pendingProposals.length || issues.length" class="panel">
      <h2>Pending changes</h2>
      <ul class="details">
        <li v-for="p in pendingSummary" :key="p.id">
          <span>{{ p.name }}</span>
          <span>{{ p.from }} → <strong>{{ p.to }}</strong></span>
        </li>
        <li v-for="title in pendingProposals" :key="title"><span>{{ title }}</span><strong>Accepted</strong></li>
      </ul>
      <ul v-if="issues.length" class="issues">
        <li v-for="(i, n) in issues" :key="n">{{ getRule(i.ruleId).name }}: {{ i.message }}</li>
      </ul>
      <p class="hint">
        {{ issues.length ? `Fix these before the New Year phase ends, or the affected changes are dropped.` : thisYear ? `Takes effect this year, as soon as you move on from the New Year.` : `Takes effect in ${effectiveYear(s)}, when that New Year phase ends.` }}
      </p>
      <button class="btn" @click="game.clearPendingRules()">Cancel all changes</button>
    </section>

    <section v-if="proposals.length" class="panel">
      <h2>Proposals</h2>
      <button v-for="p in proposals" :key="p.id" class="proposal" @click="openId = p.id">
        <span>
          <span class="name">{{ p.title }}</span>
          <span class="hint">{{ p.proponent }}. {{ headlineImpact(p) }}</span>
        </span>
        <span class="open" aria-hidden="true">›</span>
      </button>
      <p class="hint">Tap one to see what it might change. Accepted proposals take effect {{ thisYear ? 'this year, when you move on from the New Year' : 'next year' }}.</p>
    </section>

    <ProposalDialog :proposal="opened" @close="openId = null" @accept="(id) => answer(id, true)" @reject="(id) => answer(id, false)" />

    <button v-if="categories.length" class="btn" @click="showAdvanced = !showAdvanced">Advanced options {{ showAdvanced ? '▴' : '▾' }}</button>

    <CollapsibleSection v-for="c in showAdvanced ? categories : []" :id="c.name" :key="c.name" :title="c.name">
      <template #tags>
        <span v-if="c.pendingCount" class="tag">{{ c.pendingCount }} pending</span>
        <span v-if="c.issueCount" class="tag bad">{{ c.issueCount }} to fix</span>
      </template>

      <article v-for="d in c.rules" :key="d.id" class="rule">
        <header>
          <span class="name">{{ d.name }}</span>
          <span class="value">
            {{ fmt(d, current(d)) }}
            <template v-if="pending.has(d.id)"> → <strong>{{ fmt(d, pending.get(d.id)) }}</strong></template>
          </span>
        </header>

        <template v-if="editable(d)">
          <!-- Numbers: a stepper, with on/off for rules that can be switched off -->
          <div v-if="d.kind === 'number'" class="controls">
            <template v-if="shown(d) !== null">
              <HoldButton class="small" :disabled="stepTo(d, -1) === null" :step="() => (held = { id: d.id, value: stepTo(d, -1)! })" :done="setHeld">−</HoldButton>
              <span class="shown">{{ fmt(d, shown(d)) }}</span>
              <HoldButton class="small" :disabled="stepTo(d, 1) === null" :step="() => (held = { id: d.id, value: stepTo(d, 1)! })" :done="setHeld">+</HoldButton>
              <button v-if="d.noneLabel" class="btn small" @click="set(d, null)">{{ d.noneLabel }}</button>
            </template>
            <button
              v-else
              class="btn small"
              @click="set(d, (d.defaultValue as number) ?? numberBounds(s, d, config).min)"
            >
              Introduce ({{ fmt(d, (d.defaultValue as number) ?? numberBounds(s, d, config).min) }})
            </button>
          </div>
          <!-- Options -->
          <div v-else-if="d.kind === 'options'" class="choices">
            <!-- Unavailable options are left out rather than grayed -->
            <button
              v-for="o in d.options.filter((o) => optionAvailable(d, o) || current(d) === o)"
              :key="o"
              class="btn small"
              :class="{ chosen: shown(d) === o }"
              @click="set(d, o)"
            >
              {{ fmt(d, o) }}
            </button>
          </div>
          <!-- Yes / no -->
          <div v-else class="choices">
            <button class="btn small" :class="{ chosen: shown(d) === true }" @click="set(d, true)">Yes</button>
            <button class="btn small" :class="{ chosen: shown(d) === false }" @click="set(d, false)">No</button>
          </div>
          <p class="limits">{{ limitsText(d) }}</p>
          <button v-if="pending.has(d.id)" class="link" @click="game.cancelPendingRule(d.id)">Undo change</button>
        </template>
        <p v-else class="limits">{{ whyUnavailable(d) }}</p>

        <p v-for="(i, n) in issuesFor(d.id)" :key="n" class="issue">{{ i.message }}</p>
        <!-- Why there is no title game to choose yet (Jeff, Dec 30) -->
        <p v-if="d.id === 'CHAMPIONSHIP_FORMAT' && titleNote" class="history">{{ titleNote }}</p>
        <details class="about" @toggle="(e) => (e.target as HTMLDetailsElement).open ? openAbout.add(d.id) : openAbout.delete(d.id)">
          <summary>How it works</summary>
          <MoneyRuleAbout v-if="MONEY_TEXT[d.id] && openAbout.has(d.id)" :rule-id="d.id" :text="MONEY_TEXT[d.id]!" :sharing="sharingShown" :method="methodShown" :current="current(d)" :shown="shown(d)" />
          <RuleAbout v-else-if="RULE_TEXT[d.id]" :text="RULE_TEXT[d.id]!" :options="d.kind === 'options' ? d.options.filter((o) => optionAvailable(d, o) || current(d) === o) : []" :shown="shown(d)" :name="(o) => fmt(d, o)" />
        </details>
      </article>
    </CollapsibleSection>
  </ManagementFrame>
</template>

<style scoped>
h2 { margin: 0 0 8px; color: var(--accent); font-size: 15px; text-transform: uppercase; }
.hint { margin: 4px 0; font-size: 12px; opacity: 0.8; line-height: 1.4; }
.issues { margin: 8px 0; padding-left: 18px; color: var(--bad); font-size: 12px; }
.tag { margin-left: 8px; color: var(--ink); font-weight: normal; font-size: 12px; text-transform: none; }
.tag.bad, .issue { color: var(--bad); }
.rule { padding: 8px 0; border-top: 1px solid var(--panel-light); }
.rule header { display: flex; justify-content: space-between; gap: 8px; }
.name { font-weight: bold; }
.value { text-align: right; }
.controls, .choices { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-top: 6px; }
.shown { min-width: 80px; text-align: center; }
.btn.small { padding: 4px 8px; font-size: 12px; min-height: 32px; }
.btn.chosen { background: var(--accent); color: var(--panel); }
.limits { margin: 4px 0 0; font-size: 12px; opacity: 0.75; }
.issue { margin: 4px 0 0; font-size: 12px; }
.link { background: none; border: 0; padding: 0; color: var(--accent); font: inherit; font-size: 12px; text-decoration: underline; cursor: pointer; }
.about { margin-top: 4px; font-size: 12px; }
.history { margin: 8px 0 4px; padding: 8px 10px; border-left: 3px solid var(--accent); font-size: 12px; line-height: 1.45; }
.strike-panel h2 { color: var(--bad); }
.proposal { display: flex; justify-content: space-between; align-items: center; gap: 8px; width: 100%; padding: 10px 0; border: 0; border-top: 1px solid var(--panel-light); background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.proposal:first-of-type { border-top: 0; padding-top: 0; }
.proposal .name, .proposal .hint { display: block; }
.open { color: var(--accent); font-size: 20px; }
.about summary { cursor: pointer; opacity: 0.75; }
.about p { margin: 4px 0; line-height: 1.4; }
</style>
