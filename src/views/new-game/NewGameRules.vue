<script setup lang="ts">
import HoldButton from '@/components/ui/HoldButton.vue'
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useNewGameStore } from '@/stores/newGame'
import CollapsibleSection from '@/components/ui/CollapsibleSection.vue'
import { provideAccordion } from '@/components/ui/accordion'
import { RULE_CATALOG } from '@/data/rules/catalog'
import { EVENT_CATALOG } from '@/data/events'
import { getRule, isActive, isOptionAvailable, meets } from '@/engine/rules/rules'
import { formatRuleValue, isDirectlyEditable, numberBounds, proposedRules } from '@/engine/rules/validate'
import { foundingChanges, foundingIssues, foundingRuleView } from '@/engine/rules/founding'
import type { RuleId, RuleValue } from '@/types/game'
import type { NumberRule, RuleDefinition, RuleRequirement } from '@/types/rules'

// A new league's starting rules (Jeff, Dec 14): any rule the owner could ever set, at any value
// possible from the start. The era's discoveries, each rule's prerequisites and options, bounds
// and the checks between rules still hold; yearly limits and reversal windows don't. A rule whose
// discovery hasn't happened yet says so, as on League Rules.

const router = useRouter()
const draft = useNewGameStore()
provideAccordion()

const view = computed(() => foundingRuleView(draft.startYear, draft.options.events, draft.teamCount))
const era = computed(() => view.value.rules.enacted)
const config = computed(() => proposedRules(era.value, foundingChanges(view.value, draft.startingRules)))
const issues = computed(() => foundingIssues(view.value, draft.startingRules))
const issuesFor = (id: RuleId) => issues.value.filter((i) => i.ruleId === id)

const changed = (d: RuleDefinition) => d.id in draft.startingRules && draft.startingRules[d.id] !== era.value[d.id]
const shown = (d: RuleDefinition) => config.value[d.id] ?? null
const fmt = (d: RuleDefinition, v: RuleValue | undefined) => formatRuleValue(d, v, config.value)
const editable = (d: RuleDefinition) => isActive(view.value, d.id, config.value)

const categories = computed(() => {
  const by = new Map<string, RuleDefinition[]>()
  for (const d of RULE_CATALOG) if (isDirectlyEditable(d)) by.set(d.category, [...(by.get(d.category) ?? []), d])
  return [...by.entries()].map(([name, rules]) => ({
    name,
    rules,
    changedCount: rules.filter(changed).length,
    issueCount: rules.filter((r) => issuesFor(r.id).length).length,
  }))
})

function set(d: RuleDefinition, v: RuleValue) {
  if (v === era.value[d.id]) draft.resetStartingRule(d.id)
  else draft.setStartingRule(d.id, v)
}

function stepTo(d: NumberRule, dir: 1 | -1): number | null {
  const v = shown(d)
  if (typeof v !== 'number') return null
  const { min, max } = numberBounds(view.value, d, config.value)
  const next = Math.round((v + dir * d.step) * 1000) / 1000
  return next < min - 1e-6 || next > max + 1e-6 ? null : next
}
/** Jump a long way at once: to the bound, or ten steps. */
function jumpTo(d: NumberRule, dir: 1 | -1): number | null {
  const v = shown(d)
  if (typeof v !== 'number') return null
  const { min, max } = numberBounds(view.value, d, config.value)
  const next = Math.round((v + dir * d.step * 10) * 1000) / 1000
  const bounded = Math.min(max, Math.max(min, next))
  return Math.abs(bounded - v) < 1e-6 ? null : bounded
}
const limitsText = (d: NumberRule) => {
  const { min, max } = numberBounds(view.value, d, config.value)
  return `${fmt(d, min)} to ${fmt(d, max)}`
}
const optionAvailable = (d: RuleDefinition, o: string) => isOptionAvailable(view.value, d.id, o, config.value)

const innovationName = (id: string) => EVENT_CATALOG.definitions.find((e) => e.id === id)?.headlines?.[0] ?? id
function requirementText(r: RuleRequirement): string {
  if ('future' in r) return 'Not available yet.'
  if ('event' in r) {
    const def = EVENT_CATALOG.definitions.find((e) => e.id === r.event)
    return def?.eventType === 'Innovation' ? `Needs: ${innovationName(r.event)}.` : `Not discovered by ${draft.startYear}.`
  }
  const parent = getRule(r.rule)
  if (r.is !== undefined) return `Needs ${parent.name}: ${fmt(parent, r.is)}.`
  if (r.not !== undefined) return `Needs ${parent.name} other than ${fmt(parent, r.not)}.`
  return `Needs ${parent.name} of at least ${fmt(parent, r.atLeast)}.`
}
const whyUnavailable = (d: RuleDefinition) =>
  [...new Set(d.requires.filter((r) => !meets(view.value, r, config.value)).map(requirementText))].join(' ') || 'Its prerequisites are not met.'

const total = computed(() => Object.keys(draft.startingRules).length)
const resetAll = () => (draft.startingRules = {})
</script>

<template>
  <main class="screen">
    <h2>Starting rules</h2>
    <section class="panel">
      <p class="hint">
        Your league starts with the {{ draft.startYear }} rules. Change any rule that exists by then, to any value it allows:
        there are no yearly limits before the first season. Rules for things not yet discovered open up as the game goes on.
      </p>
      <ul v-if="issues.length" class="issues">
        <li v-for="(i, n) in issues" :key="n">{{ getRule(i.ruleId).name }}: {{ i.message }}</li>
      </ul>
      <p v-if="issues.length" class="hint">Changes with a problem are left out when the league starts.</p>
      <button v-if="total" class="btn small" @click="resetAll">Back to the {{ draft.startYear }} rules</button>
    </section>

    <CollapsibleSection v-for="c in categories" :id="c.name" :key="c.name" :title="c.name">
      <template #tags>
        <span v-if="c.changedCount" class="tag">{{ c.changedCount }} changed</span>
        <span v-if="c.issueCount" class="tag bad">{{ c.issueCount }} to fix</span>
      </template>

      <article v-for="d in c.rules" :key="d.id" class="rule">
        <header>
          <span class="name">{{ d.name }}</span>
          <span class="value">
            <template v-if="changed(d)">{{ fmt(d, era[d.id]) }} → <strong>{{ fmt(d, shown(d)) }}</strong></template>
            <template v-else>{{ fmt(d, shown(d)) }}</template>
          </span>
        </header>

        <template v-if="editable(d)">
          <div v-if="d.kind === 'number'" class="controls">
            <template v-if="shown(d) !== null">
              <button class="btn small" :disabled="jumpTo(d, -1) === null" aria-label="Down ten steps" @click="set(d, jumpTo(d, -1)!)">«</button>
              <HoldButton class="small" :disabled="stepTo(d, -1) === null" :step="() => set(d, stepTo(d, -1)!)">−</HoldButton>
              <span class="shown">{{ fmt(d, shown(d)) }}</span>
              <HoldButton class="small" :disabled="stepTo(d, 1) === null" :step="() => set(d, stepTo(d, 1)!)">+</HoldButton>
              <button class="btn small" :disabled="jumpTo(d, 1) === null" aria-label="Up ten steps" @click="set(d, jumpTo(d, 1)!)">»</button>
              <button v-if="d.noneLabel" class="btn small" @click="set(d, null)">{{ d.noneLabel }}</button>
            </template>
            <button v-else class="btn small" @click="set(d, (d.defaultValue as number) ?? numberBounds(view, d, config).min)">
              Introduce ({{ fmt(d, (d.defaultValue as number) ?? numberBounds(view, d, config).min) }})
            </button>
          </div>
          <div v-else-if="d.kind === 'options'" class="choices">
            <button
              v-for="o in d.options.filter((o) => optionAvailable(d, o) || shown(d) === o)"
              :key="o"
              class="btn small"
              :class="{ chosen: shown(d) === o }"
              @click="set(d, o)"
            >
              {{ fmt(d, o) }}
            </button>
          </div>
          <div v-else class="choices">
            <button class="btn small" :class="{ chosen: shown(d) === true }" @click="set(d, true)">Yes</button>
            <button class="btn small" :class="{ chosen: shown(d) === false }" @click="set(d, false)">No</button>
          </div>
          <p v-if="d.kind === 'number'" class="limits">{{ limitsText(d) }}</p>
          <button v-if="changed(d)" class="link" @click="draft.resetStartingRule(d.id)">Back to {{ fmt(d, era[d.id]) }}</button>
        </template>
        <p v-else class="limits">{{ whyUnavailable(d) }}</p>

        <p v-for="(i, n) in issuesFor(d.id)" :key="n" class="issue">{{ i.message }}</p>
        <details class="about">
          <summary>About</summary>
          <p v-if="d.effects">{{ d.effects }}</p>
          <p v-if="d.notes" class="hint">{{ d.notes }}</p>
        </details>
      </article>
    </CollapsibleSection>

    <div class="row">
      <button class="btn primary" @click="router.push({ name: 'new-game-options' })">Done</button>
    </div>
  </main>
</template>

<style scoped>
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
.about summary { cursor: pointer; opacity: 0.75; }
.about p { margin: 4px 0; line-height: 1.4; }
</style>
