<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useGameStore } from '@/stores/game'
import { usePlayerCardStore } from '@/stores/playerCard'
import { useRosterPreviewStore } from '@/stores/rosterPreview'
import ValueDot from '@/components/players/ValueDot.vue'
import { rosterPreview, type PlaceChange, type PreviewRow } from '@/engine/scouting/rosterPreview'
import { EVALUATOR_COLORS, EVALUATOR_LABELS, type RosterSide } from '@/engine/scouting/rosterView'
import type { Evaluator } from '@/types/scouting'

// Your roster before and after a proposal (Jeff, Dec 28), with every place on the depth chart that
// changes marked. Only looking: nothing is decided here.

const game = useGameStore()
const card = usePlayerCardStore()
const preview = useRosterPreviewStore()

const when = ref<'before' | 'after'>('after')
const who = ref<Evaluator>('gm')
/** Every position that changes, on any unit; or one unit in full. */
const show = ref<'changes' | RosterSide>('changes')
const SHOW: { id: 'changes' | RosterSide; label: string }[] = [
  { id: 'changes', label: 'Changes' },
  { id: 'off', label: 'Off' },
  { id: 'def', label: 'Def' },
  { id: 'st', label: 'ST' },
]
watch(() => preview.proposal, (p) => {
  if (!p) return
  when.value = 'after'
  show.value = 'changes'
})

const evaluators = computed(() => game.rosterEvaluators)
const viewer = computed<Evaluator>(() => (evaluators.value.includes(who.value) ? who.value : (evaluators.value[0] ?? 'scout')))
const sides = computed(() => {
  const p = preview.proposal
  return p ? (['off', 'def', 'st'] as RosterSide[]).map((side) => ({ side, ...rosterPreview(game.game, game.game.userFranchiseId, p, viewer.value, side) })) : []
})
const summary = computed(() => sides.value.flatMap((x) => x.positions))

/** Rows by position, kickers together. */
const groups = computed(() => {
  const out: { key: string; st: boolean; rows: PreviewRow[] }[] = []
  for (const x of sides.value) {
    if (show.value !== 'changes' && show.value !== x.side) continue
    const st = x.side === 'st'
    const touched = new Set([...x.before, ...x.after].filter((r) => r.change).map((r) => (st ? 'st' : r.position)))
    for (const row of x[when.value]) {
      const position = st ? 'st' : row.position
      if (show.value === 'changes' && !touched.has(position)) continue
      const key = `${x.side}-${position}`
      if (out.at(-1)?.key === key) out.at(-1)!.rows.push(row)
      else out.push({ key, st, rows: [row] })
    }
  }
  return out
})

const TONE: Record<PlaceChange, 'good' | 'bad' | 'move'> = { joins: 'good', starts: 'good', up: 'move', leaves: 'bad', benched: 'bad', down: 'move' }
/** What happens to him, told from the side being shown. */
function note(r: PreviewRow): string {
  const later = when.value === 'before'
  switch (r.change) {
    case 'joins': return preview.proposal?.renewal ? 'Re-signed' : 'New'
    case 'leaves': return 'Leaves'
    case 'starts': return later ? `Will start (${r.other})` : `Starts (was ${r.other})`
    case 'benched': return later ? `To the bench (${r.other})` : `Benched (was ${r.other})`
    case 'up':
    case 'down': return later ? `Moves to ${r.other}` : `Was ${r.other}`
    default: return ''
  }
}
const delta = (a: number | null, b: number | null) => (a === null || b === null || a === b ? '' : b > a ? 'good' : 'bad')
</script>

<template>
  <Teleport to="body">
    <div v-if="preview.proposal" class="overlay" :style="{ zIndex: preview.layer }" @click.self="preview.close()">
      <div class="sheet" role="dialog" aria-modal="true" aria-label="Your roster before and after">
        <header class="top">
          <div class="title">
            <h2>{{ preview.proposal.title }}</h2>
            <button class="close" aria-label="Close" @click="preview.close()">✕</button>
          </div>
          <div class="toggle" role="group" aria-label="Before or after">
            <button :class="{ active: when === 'before' }" :aria-pressed="when === 'before'" @click="when = 'before'">{{ preview.proposal.renewal ? 'Without him' : 'Before' }}</button>
            <button :class="{ active: when === 'after' }" :aria-pressed="when === 'after'" @click="when = 'after'">{{ preview.proposal.renewal ? 'With him' : 'After' }}</button>
          </div>
          <div class="controls">
            <span class="chips">
              <button v-for="e in evaluators" :key="e" class="chip" :class="{ active: e === viewer }" :style="e === viewer ? undefined : { color: EVALUATOR_COLORS[e] }" @click="who = e">{{ EVALUATOR_LABELS[e] }}</button>
            </span>
            <span class="chips">
              <button v-for="x in SHOW" :key="x.id" class="chip" :class="{ active: x.id === show }" @click="show = x.id">{{ x.label }}</button>
            </span>
          </div>
        </header>

        <div class="body">
          <ul v-if="summary.length" class="summary">
            <li v-for="p in summary" :key="p.position">
              <span>{{ p.label }} starters</span>
              <span>{{ p.before ?? 'none' }} → <b :class="delta(p.before, p.after)">{{ p.after ?? 'none' }}</b><span v-if="p.open" class="bad"> · {{ p.open }} open</span></span>
            </li>
          </ul>
          <p v-if="!groups.length" class="note">{{ show === 'changes' ? "Nobody's place on the depth chart changes." : 'Nobody here.' }}</p>
          <section v-for="g in groups" :key="g.key" class="group">
            <template v-for="(r, i) in g.rows" :key="r.id">
              <p v-if="!g.st && !r.starter && g.rows[i - 1]?.starter" class="bench">Bench</p>
              <button class="row" :class="r.change ? TONE[r.change] : undefined" @click="card.open(r.id)">
                <span class="place">{{ r.place }}</span>
                <span class="who">
                  <span class="name" :class="{ gone: r.change === 'leaves' }">{{ r.name }}</span>
                  <span class="meta">{{ r.age }}<template v-if="note(r)"> · <b>{{ note(r) }}</b></template></span>
                </span>
                <ValueDot :value="r.value" :spread="r.spread" :others="r.others" :show-spread="false" />
              </button>
            </template>
          </section>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.overlay { position: fixed; inset: 0; background: rgba(0, 0, 0, 0.6); display: flex; align-items: center; justify-content: center; padding: 8px; }
.sheet {
  background: var(--panel); color: var(--ink); border: 2px solid var(--panel-light); box-shadow: 4px 4px 0 var(--shadow);
  width: min(560px, 100%); height: 90vh; height: 90dvh; display: flex; flex-direction: column; min-height: 0;
}
.top { padding: 10px 12px; border-bottom: 2px solid var(--panel-light); flex: none; display: grid; gap: 8px; }
.title { display: flex; align-items: center; gap: 8px; }
.title h2 { margin: 0; font-size: 16px; flex: 1; }
.close { border: 0; background: none; color: var(--ink); font: inherit; font-size: 16px; cursor: pointer; min-width: 32px; min-height: 32px; }
.toggle { display: grid; grid-template-columns: 1fr 1fr; border: 1px solid var(--accent); }
.toggle button { min-height: 38px; border: 0; background: none; color: var(--ink); font: inherit; cursor: pointer; }
.toggle .active { background: var(--accent); color: var(--panel); font-weight: bold; }
.controls { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 6px; }
.chips { display: inline-flex; gap: 4px; }
.chip { background: none; border: 1px solid var(--panel-light); color: var(--ink); font: inherit; font-size: 12px; padding: 4px 8px; cursor: pointer; }
.chip.active { color: var(--accent); border-color: var(--accent); }
.body { overflow-y: auto; padding: 8px 12px 14px; min-height: 0; display: grid; gap: 12px; align-content: start; }
.summary { list-style: none; margin: 0; padding: 0 0 8px; border-bottom: 1px solid var(--panel-light); display: grid; gap: 4px; font-size: 13px; }
.summary li { display: flex; justify-content: space-between; gap: 8px; }
.summary .good { color: var(--chart-3); }
.bad { color: var(--bad); }
.note { margin: 0; font-size: 12px; opacity: 0.8; }
.group { display: grid; }
.bench { margin: 0; padding: 6px 0 2px; font-size: 10px; text-transform: uppercase; letter-spacing: 1px; opacity: 0.6; }
.row {
  display: grid; grid-template-columns: 58px 1fr 84px; gap: 8px; align-items: center; width: 100%; min-height: 42px; padding: 4px 6px;
  background: none; color: var(--ink); border: 0; border-bottom: 1px solid var(--panel-light); border-left: 3px solid transparent; font: inherit; text-align: left; cursor: pointer;
}
.place { font-size: 12px; opacity: 0.8; overflow-wrap: anywhere; }
.who { display: grid; min-width: 0; }
.name { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.name.gone { text-decoration: line-through; }
.meta { font-size: 11px; opacity: 0.85; }
.row.good { border-left-color: var(--chart-3); background: rgba(52, 211, 153, 0.12); }
.row.good .meta b, .row.good .place { color: var(--chart-3); opacity: 1; }
.row.bad { border-left-color: var(--bad); background: rgba(239, 68, 68, 0.12); }
.row.bad .meta b, .row.bad .place { color: var(--bad); opacity: 1; }
.row.move .meta b { font-weight: normal; color: var(--accent); }
</style>
