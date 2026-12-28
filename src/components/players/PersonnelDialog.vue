<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import PixelDialog from '@/components/ui/PixelDialog.vue'
import ValueDot from '@/components/players/ValueDot.vue'
import DealCard from '@/components/players/DealCard.vue'
import { useGameStore } from '@/stores/game'
import { useHelpStore } from '@/stores/help'
import { usePlayerCardStore } from '@/stores/playerCard'
import { useRosterPreviewStore } from '@/stores/rosterPreview'
import { decisionView, type DecisionCard } from '@/engine/acquisition/view'
import { EVALUATOR_COLORS } from '@/engine/scouting/rosterView'
import type { Evaluator } from '@/types/scouting'
import { formatSalary } from '@/utils/format'

// One personnel decision at a time (Player Acquisition §4, §8, §9): free-agent signings,
// renewals, foundation players and important preseason cuts. Every alternative is firm; the
// GM's pick is marked. After a choice the market carries on, and the next decision (if any)
// shows here, until there are none.

const props = defineProps<{ decisionId: string | null }>()
const emit = defineEmits<{ close: [] }>()
const store = useGameStore()
const card = usePlayerCardStore()
const preview = useRosterPreviewStore()
/** The roster with and without him (Jeff, Dec 28). */
function seeRoster(c: DecisionCard) {
  const cut = c.kind === 'release'
  preview.open({
    title: `${view.value?.action ?? 'Sign'} ${c.row?.name ?? ''}`,
    incoming: cut ? [] : [c.playerId], outgoing: cut ? [c.playerId] : [], renewal: c.kind === 'resign',
  })
}

const KINDS = ['personnelAcquisition', 'importantRelease']
const LEGEND: Record<Evaluator, string> = { scout: "Scouts' evaluation", coach: "Coach's evaluation", gm: "GM's evaluation" }
const current = ref<string | null>(null)
const decision = computed(() => {
  const g = store.game
  const open = g.decisions.filter((d) => KINDS.includes(d.kind) && d.refs.franchiseId === g.userFranchiseId)
  return open.find((d) => d.id === (current.value ?? props.decisionId)) ?? (current.value ? open[0] : null) ?? null
})
const view = computed(() => (decision.value ? decisionView(store.game, decision.value) : null))

const help = useHelpStore()
watch(() => !!view.value, (open) => { if (open) void help.showOnce('players') }, { immediate: true })
// Built on his Team Settings: if he has changed them since, his GM builds the choice again (Jeff, Dec 18).
watch(() => decision.value?.id, (id) => { if (id) void store.refreshDecision(id) }, { immediate: true })

const terms = (c: DecisionCard) =>
  c.kind === 'release'
    ? c.salary > 0 ? `${formatSalary(c.salary)} guaranteed still owed` : 'Nothing more owed'
    : `${formatSalary(c.salary)}/yr · ${c.years} yr${c.years === 1 ? '' : 's'} · ${c.guarantee}`

const confirming = ref<DecisionCard | 'skip' | null>(null)
const confirmTitle = computed(() => {
  const c = confirming.value
  if (!c || !view.value) return ''
  if (c === 'skip') return `${view.value.skip}?`
  return c.deal ? 'Make this trade?' : `${view.value.action} ${c.row?.name ?? ''}?`
})

async function choose() {
  const c = confirming.value
  const d = decision.value
  confirming.value = null
  if (!c || !d) return
  await store.choosePlayer(d.id, c === 'skip' ? null : c.playerId)
  const g = store.game
  const next = g.decisions.find((x) => KINDS.includes(x.kind) && x.refs.franchiseId === g.userFranchiseId)
  if (next) current.value = next.id
  else close()
}
function close() {
  current.value = null
  emit('close')
}
</script>

<template>
  <Teleport to="body">
    <div v-if="view && decision" class="overlay" @click.self="close">
      <div class="sheet" role="dialog" aria-modal="true" :aria-label="view.title">
        <header class="top">
          <div class="title">
            <h2>{{ view.title }}</h2>
            <button class="close" aria-label="Close" @click="close">✕</button>
          </div>
          <p class="sub">{{ view.intro }}</p>
          <p v-if="view.needs.length || view.strengths.length" class="needs">
            <template v-if="view.needs.length"><b>Team needs:</b> {{ view.needs.join(', ') }}</template>
            <template v-if="view.needs.length && view.strengths.length"> · </template>
            <template v-if="view.strengths.length"><b>Strengths:</b> {{ view.strengths.join(', ') }}</template>
          </p>
        </header>
        <div class="body">
          <template v-for="c in view.cards" :key="c.playerId">
            <DealCard v-if="c.deal" :deal="c.deal" action="Trade" :busy="store.busy" @choose="confirming = c" />
            <article v-else-if="c.row" class="option">
              <div class="head">
                <span class="who">
                  <button class="name" @click="card.open(c.playerId)">{{ c.row.name }}</button>
                  <span class="position"> - {{ c.row.positionLabel }}</span>
                </span>
                <button class="btn" :disabled="store.busy" @click="confirming = c">{{ view.action }}</button>
              </div>
              <p class="meta">age {{ c.row.age }} · {{ terms(c) }}</p>
              <ValueDot :value="c.row.value" :spread="c.row.spread" :others="c.row.others" :half="view.scale" />
              <p v-if="c.pitch" class="pitch">{{ c.pitch }}</p>
              <p class="report">{{ c.row.report }}</p>
              <div class="badges">
                <span v-if="c.suggested" class="badge suggest">GM's pick</span>
                <span v-for="x in c.pros" :key="x" class="badge pro">{{ x }}</span>
                <span v-for="x in c.cons" :key="x" class="badge con">{{ x }}</span>
              </div>
              <button class="btn small look" @click="seeRoster(c)">See Your Roster</button>
            </article>
          </template>
        </div>
        <footer class="foot">
          <p class="legend">
            <span><span class="swatch tail" />Uncertainty</span>
            <span v-for="e in view.legend" :key="e"><span class="swatch" :style="{ background: EVALUATOR_COLORS[e] }" />{{ LEGEND[e] }}</span>
            <span class="scale">Scale ±{{ view.scale }}</span>
          </p>
          <button v-if="view.skip" class="btn" :disabled="store.busy" @click="confirming = 'skip'">{{ view.skip }}</button>
        </footer>
      </div>
    </div>

    <PixelDialog :open="!!confirming" :title="confirmTitle" @close="confirming = null">
      <p v-if="confirming === 'skip'">
        {{ view?.skipNote }}
      </p>
      <p v-else-if="confirming?.deal">You give {{ confirming.deal.give.map((i) => i.label).join(', ') }}; you get {{ confirming.deal.get.map((i) => i.label).join(', ') }}.</p>
      <p v-else-if="confirming">{{ confirming.row?.name }}: {{ terms(confirming) }}.</p>
      <template #footer>
        <button class="btn" @click="confirming = null">Cancel</button>
        <button class="btn" @click="choose">Confirm</button>
      </template>
    </PixelDialog>
  </Teleport>
</template>

<style scoped>
.overlay { position: fixed; inset: 0; background: rgba(0, 0, 0, 0.6); display: flex; align-items: center; justify-content: center; z-index: 9; padding: 8px; } /* above the pinned banner (6), below dialogs (10) and the Player Card */
.sheet {
  background: var(--panel); color: var(--ink); border: 2px solid var(--panel-light); box-shadow: 4px 4px 0 var(--shadow);
  width: min(560px, 100%); max-height: min(94vh, 100%); display: flex; flex-direction: column; min-height: 0;
}
.top { padding: 10px 12px 8px; border-bottom: 2px solid var(--panel-light); flex: none; }
.title { display: flex; align-items: center; gap: 8px; }
.title h2 { margin: 0; font-size: 16px; flex: 1; }
.close { border: 0; background: none; color: var(--ink); font: inherit; font-size: 16px; cursor: pointer; min-width: 32px; min-height: 32px; }
.sub { margin: 4px 0 0; font-size: 11px; opacity: 0.8; line-height: 1.4; }
.body { overflow-y: auto; padding: 4px 12px 14px; min-height: 0; }
.option { border-bottom: 1px solid var(--panel-light); padding: 10px 0; display: grid; gap: 6px; }
.head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.name { font: inherit; font-size: 15px; color: var(--accent); background: none; border: 0; padding: 0; cursor: pointer; text-align: left; }
.who { font-size: 15px; }
/* The position next to the name, same size, in white (Jeff, Dec 14). */
.position { color: var(--ink); }
.meta { margin: 0; font-size: 12px; opacity: 0.85; }
.report { margin: 0; font-size: 12px; line-height: 1.4; font-style: italic; }
.badges { display: flex; flex-wrap: wrap; gap: 6px; }
.badge { font-size: 11px; padding: 1px 6px; border: 1px solid var(--panel-light); opacity: 0.9; }
.badge.suggest { border-color: var(--accent); color: var(--accent); }
.badge.pro { border-color: var(--chart-3); color: var(--chart-3); }
.badge.con { border-color: var(--bad); color: var(--bad); }
.foot { padding: 8px 12px; border-top: 2px solid var(--panel-light); display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; flex: none; }
.needs { margin: 6px 0 0; font-size: 12px; line-height: 1.4; }
.pitch { margin: 0; font-size: 12px; line-height: 1.4; }
.legend { margin: 0; display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 11px; opacity: 0.85; align-items: center; }
.legend > span { display: inline-flex; align-items: center; gap: 4px; }
.swatch { display: inline-block; width: 3px; height: 12px; }
.swatch.tail { width: 14px; height: 8px; background: color-mix(in srgb, var(--accent) 30%, transparent); }
.look { justify-self: start; margin-top: 6px; }
</style>
