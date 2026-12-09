<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useGameStore } from '@/stores/game'
import ManagementFrame from '@/views/game/ManagementFrame.vue'
import { RULE_CATALOG } from '@/data/rules/catalog'
import { EVENT_CATALOG } from '@/data/events'
import { getRule, isActive, isOptionAvailable, meets } from '@/engine/rules/rules'
import { effectiveYear, formatRuleValue, isDirectlyEditable, numberBounds, proposedRules } from '@/engine/rules/validate'
import type { RuleId, RuleValue } from '@/types/game'
import type { NumberRule, RuleDefinition, RuleRequirement } from '@/types/rules'

// League Rules (Rules & Innovations §8): collapsible categories with current and pending
// values, limits and why a rule is unavailable. Changes wait in a pending batch, validated
// together, and take effect next March 1. Rules that move only through proposals are shown
// read-only until proposals exist.

const game = useGameStore()
const s = computed(() => game.state!)
const pending = computed(() => new Map(s.value.rules.pending.map((p) => [p.ruleId, p.value])))
const config = computed(() => proposedRules(s.value.rules.enacted, s.value.rules.pending))
const issues = computed(() => game.ruleIssues)
const issuesFor = (id: RuleId) => issues.value.filter((i) => i.ruleId === id)

const categories = computed(() => {
  const by = new Map<string, RuleDefinition[]>()
  for (const d of RULE_CATALOG) by.set(d.category, [...(by.get(d.category) ?? []), d])
  return [...by.entries()].map(([name, rules]) => ({
    name,
    rules,
    pendingCount: rules.filter((r) => pending.value.has(r.id)).length,
    issueCount: rules.filter((r) => issuesFor(r.id).length).length,
  }))
})

const openName = ref<string | null>(null)
function toggle(name: string, e: Event) {
  const opening = openName.value !== name
  openName.value = opening ? name : null
  if (!opening) return
  const el = (e.currentTarget as HTMLElement).closest('details')
  nextTick(() => el?.scrollIntoView({ block: 'nearest' }))
}

// ---- Values and limits ----

const current = (d: RuleDefinition) => s.value.rules.enacted[d.id] ?? null
const shown = (d: RuleDefinition) => (pending.value.has(d.id) ? pending.value.get(d.id)! : current(d))
const fmt = (d: RuleDefinition, v: RuleValue | undefined) => formatRuleValue(d, v)

/** In force now (prerequisites met by the enacted rules). */
const activeNow = (d: RuleDefinition) => isActive(s.value, d.id)
/** Can be set for next year: in force in the pending configuration, and set directly. */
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

// ---- Edits ----

const set = (d: RuleDefinition, v: RuleValue) => game.setPendingRule(d.id, v)
const pendingSummary = computed(() =>
  s.value.rules.pending.map((p) => {
    const d = getRule(p.ruleId)
    return { id: p.ruleId, name: d.name, from: fmt(d, current(d)), to: fmt(d, p.value) }
  }),
)
</script>

<template>
  <ManagementFrame screen="league-rules">
    <section class="panel">
      <h2>Pending changes</h2>
      <p v-if="!pendingSummary.length" class="hint">
        None. Changes you make wait here and take effect together on Mar. 1, {{ effectiveYear(s) }}.
      </p>
      <template v-else>
        <ul class="details">
          <li v-for="p in pendingSummary" :key="p.id">
            <span>{{ p.name }}</span>
            <span>{{ p.from }} → <strong>{{ p.to }}</strong></span>
          </li>
        </ul>
        <ul v-if="issues.length" class="issues">
          <li v-for="(i, n) in issues" :key="n">{{ getRule(i.ruleId).name }}: {{ i.message }}</li>
        </ul>
        <p class="hint">
          {{ issues.length ? 'Fix these before Mar. 1, or the affected changes are dropped.' : `Takes effect Mar. 1, ${effectiveYear(s)}.` }}
        </p>
        <button class="btn" @click="game.clearPendingRules()">Cancel all changes</button>
      </template>
    </section>

    <details v-for="c in categories" :key="c.name" class="panel section" :open="openName === c.name">
      <summary @click.prevent="toggle(c.name, $event)">
        <span>
          {{ c.name }}
          <span v-if="c.pendingCount" class="tag">{{ c.pendingCount }} pending</span>
          <span v-if="c.issueCount" class="tag bad">{{ c.issueCount }} to fix</span>
        </span>
      </summary>

      <article v-for="d in c.rules" :key="d.id" class="rule" :class="{ off: !activeNow(d) && !editable(d) }">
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
              <button class="btn small" :disabled="stepTo(d, -1) === null" @click="set(d, stepTo(d, -1)!)">−</button>
              <span class="shown">{{ fmt(d, shown(d)) }}</span>
              <button class="btn small" :disabled="stepTo(d, 1) === null" @click="set(d, stepTo(d, 1)!)">+</button>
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
            <button
              v-for="o in d.options"
              :key="o"
              class="btn small"
              :class="{ chosen: shown(d) === o }"
              :disabled="!optionAvailable(d, o) && current(d) !== o"
              @click="set(d, o)"
            >
              {{ o }}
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
        <details class="about">
          <summary>About</summary>
          <p v-if="d.effects">{{ d.effects }}</p>
          <p v-if="d.notes" class="hint">{{ d.notes }}</p>
        </details>
      </article>
    </details>
  </ManagementFrame>
</template>

<style scoped>
h2 { margin: 0 0 8px; color: var(--accent); font-size: 15px; text-transform: uppercase; }
.hint { margin: 4px 0; font-size: 12px; opacity: 0.8; line-height: 1.4; }
.issues { margin: 8px 0; padding-left: 18px; color: var(--bad); font-size: 12px; }
.section > summary { display: flex; justify-content: space-between; align-items: center; min-height: 28px; cursor: pointer; list-style: none; font-weight: bold; color: var(--accent); }
.section > summary::-webkit-details-marker { display: none; }
.section > summary::after { content: '▾'; }
.section[open] > summary::after { content: '▴'; }
.section[open] > summary { margin-bottom: 8px; }
.tag { margin-left: 8px; color: var(--ink); font-weight: normal; font-size: 12px; }
.tag.bad, .issue { color: var(--bad); }
.rule { padding: 8px 0; border-top: 1px solid var(--panel-light); }
.rule.off { opacity: 0.6; }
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
