<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useGameStore } from '@/stores/game'
import { usePlayerCardStore } from '@/stores/playerCard'
import { useDealsStore } from '@/stores/deals'
import ManagementFrame from '@/views/game/ManagementFrame.vue'
import HorizontalStatBars from '@/components/ui/HorizontalStatBars.vue'
import ValueDot from '@/components/players/ValueDot.vue'
import { EVALUATOR_COLORS, EVALUATOR_LABELS, type RosterRow, type RosterSide } from '@/engine/scouting/rosterView'
import type { Evaluator } from '@/types/scouting'
import type { Position } from '@/types/people'

// Roster (Player Attributes §8): the owner's players as his staff see them. Name, position and
// age; Organizational Value; five bars (Pass, Run, Character, Durability, Fame). Individual
// ratings stay hidden. The Coach's view is the default here; switching evaluator changes
// perceptions and value, not the shared medical view or Fame. The second row is selectable.
// The owner's choices are remembered for this screen.

const game = useGameStore()
const card = usePlayerCardStore()
const deals = useDealsStore()

type Detail = 'compact' | 'report' | 'stats' | 'medical' | 'body'
const DETAILS: { id: Detail; label: string }[] = [
  { id: 'compact', label: 'Compact' },
  { id: 'report', label: 'Coach report' },
  { id: 'stats', label: 'Season Stats' },
  { id: 'medical', label: 'Medical' },
  { id: 'body', label: 'Size' },
]
type Sort = 'position' | 'value' | 'depth'
const SORTS: Sort[] = ['position', 'value', 'depth']

const KEY = 'football-owner:roster-view'
const SIDES: { id: RosterSide; label: string }[] = [
  { id: 'off', label: 'Off' },
  { id: 'def', label: 'Def' },
  { id: 'st', label: 'ST' },
]

function load(): { who?: Evaluator; detail?: Detail; sort?: Sort; filter?: Position | 'all'; side?: RosterSide } {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}')
  } catch {
    return {}
  }
}
const saved = load()
const who = ref<Evaluator>(saved.who ?? 'coach')
const detail = ref<Detail>(saved.detail ?? 'report')
const sort = ref<Sort>(saved.sort && SORTS.includes(saved.sort) ? saved.sort : 'position')
const filter = ref<Position | 'all'>(saved.filter ?? 'all')
const side = ref<RosterSide>(saved.side ?? 'off')
// A position filter belongs to one side; switching sides shows everyone on the new one.
watch(side, () => (filter.value = 'all'))
watch([who, detail, sort, filter, side], () => {
  try {
    localStorage.setItem(KEY, JSON.stringify({ who: who.value, detail: detail.value, sort: sort.value, filter: filter.value, side: side.value }))
  } catch {
    /* remembered choices are a convenience only */
  }
})

const evaluators = computed(() => game.rosterEvaluators)
const effective = computed<Evaluator>(() => (evaluators.value.includes(who.value) ? who.value : (evaluators.value[0] ?? 'scout')))
const rows = computed<RosterRow[]>(() => {
  const all = game.rosterFor(effective.value, side.value).filter((r) => filter.value === 'all' || r.position === filter.value)
  if (sort.value === 'value') return [...all].sort((a, b) => b.value - a.value)
  // Depth: the evaluator's starters at each position, then the bench, both in position order.
  if (sort.value === 'depth') return [...all.filter((r) => r.starter), ...all.filter((r) => !r.starter)]
  return all
})
const positions = computed(() => {
  const rows = game.rosterFor(effective.value, side.value)
  return [...new Map(rows.map((r) => [r.position, r.positionLabel.split('/')[0]!])).entries()].map(([value, label]) => ({ value, label }))
})

const BAR_LABELS = ['Pass', 'Run', 'Character', 'Durability', 'Fame']
const BAR_COLORS = ['#3b82f6', '#f59e0b', '#10b981', '#ef4444', '#a78bfa']
const bars = (r: RosterRow) => [
  { label: 'Pass', value: r.bars.pass },
  { label: 'Run', value: r.bars.run },
  { label: 'Character', value: r.bars.character },
  { label: 'Durability', value: r.bars.durability },
  { label: 'Fame', value: r.bars.fame },
]
const reportLabel = computed(() => `${EVALUATOR_LABELS[effective.value]} report`)
</script>

<template>
  <ManagementFrame screen="roster">
    <div class="roster">
      <section class="panel controls">
        <div class="group">
          <span class="label">View</span>
          <!-- The views you aren't on wear the color of their notch on the value line -->
          <button
            v-for="e in evaluators"
            :key="e"
            class="chip"
            :class="{ active: e === effective }"
            :style="e === effective ? undefined : { color: EVALUATOR_COLORS[e] }"
            @click="who = e"
          >
            {{ EVALUATOR_LABELS[e] }}
          </button>
        </div>
        <div class="group">
          <span class="label">Show</span>
          <select v-model="detail" class="chip" aria-label="Show">
            <option v-for="d in DETAILS" :key="d.id" :value="d.id">{{ d.id === 'report' ? reportLabel : d.label }}</option>
          </select>
          <!-- Offense, defense (two-way players at their other position) or special teams (Jeff, Dec 14) -->
          <span class="sides" role="group" aria-label="Side of the ball">
            <button v-for="sd in SIDES" :key="sd.id" class="chip" :class="{ active: sd.id === side }" @click="side = sd.id">{{ sd.label }}</button>
          </span>
        </div>
        <div class="group">
          <span class="label">Sort</span>
          <button v-for="s in SORTS" :key="s" class="chip" :class="{ active: s === sort }" @click="sort = s">{{ s }}</button>
          <select v-model="filter" class="chip" aria-label="Position filter">
            <option value="all">All</option>
            <option v-for="p in positions" :key="p.value" :value="p.value">{{ p.label }}</option>
          </select>
          <!-- Explore Positional Upgrades (Player Acquisition §7): pick a position first -->
          <button v-if="filter !== 'all'" class="chip" @click="deals.upgrades(filter)">Explore upgrades</button>
        </div>
      </section>

      <section class="panel">
        <div class="head">
          <span>Player</span>
          <span class="center">{{ side === 'st' ? 'Kicking' : 'Value' }}</span>
          <HorizontalStatBars :categories="BAR_LABELS" :colors="BAR_COLORS" />
        </div>
        <ul class="list">
          <template v-for="(r, i) in rows" :key="r.id">
          <li v-if="sort === 'depth' && side !== 'st' && !r.starter && (i === 0 || rows[i - 1]!.starter)" class="bench">Bench</li>
          <li class="player" role="button" tabindex="0" @click="card.open(r.id, rows.map((x) => x.id))" @keydown.enter="card.open(r.id, rows.map((x) => x.id))">
            <div class="main">
              <div class="who">
                <span class="name">{{ r.name }}</span>
                <span class="meta">{{ r.positionLabel }} · {{ r.age }}<template v-if="r.duty"> · <strong class="duty">{{ r.duty }}</strong></template></span>
              </div>
              <ValueDot :value="r.value" :spread="r.spread" :others="r.others" :show-spread="false" />
              <HorizontalStatBars :stats="bars(r)" :colors="BAR_COLORS" :max-value="100" />
            </div>
            <p v-if="detail === 'report'" class="second">{{ r.report }}</p>
            <p v-else-if="detail === 'stats'" class="second">{{ r.seasonStats }}</p>
            <p v-else-if="detail === 'medical'" class="second">{{ r.medical }}</p>
            <p v-else-if="detail === 'body'" class="second">{{ r.height }}, {{ r.weight }} lb</p>
          </li>
          </template>
        </ul>
        <p v-if="!rows.length" class="note">No players on the roster.</p>
      </section>
    </div>
  </ManagementFrame>
</template>

<style scoped>
.roster { display: grid; gap: 12px; }
.controls { display: grid; gap: 6px; }
.group { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.label { font-size: 11px; opacity: 0.7; min-width: 34px; text-transform: uppercase; }
.chip { background: none; border: 1px solid var(--panel-light); color: var(--ink); font: inherit; font-size: 12px; padding: 2px 8px; cursor: pointer; text-transform: capitalize; }
.chip.active { color: var(--accent); border-color: var(--accent); }
/* The open list is drawn by the browser: give it the dark theme so the text shows. */
select.chip { background: var(--panel); color-scheme: dark; }
select.chip option { background: var(--panel); color: var(--ink); }
.head { display: grid; grid-template-columns: 1fr 72px auto; gap: 8px; align-items: center; font-size: 11px; opacity: 0.8; margin-bottom: 6px; }
.center { text-align: center; }
.list { list-style: none; margin: 0; padding: 0; display: grid; }
.player { border-bottom: 1px solid var(--panel-light); padding: 6px 0; cursor: pointer; }
.player:hover .name, .player:focus-visible .name { color: var(--accent); }
.bench { margin-top: 10px; padding: 2px 0; border-bottom: 2px solid var(--accent); color: var(--accent); font-size: 12px; text-transform: uppercase; letter-spacing: 1px; }
.main { display: grid; grid-template-columns: 1fr 72px 84px; gap: 8px; align-items: center; }
.who { display: grid; min-width: 0; }
.name { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.meta { font-size: 11px; opacity: 0.7; }
.second { margin: 4px 0 0; font-size: 12px; opacity: 0.85; line-height: 1.35; }
.note { margin: 0; opacity: 0.8; font-size: 12px; }
.sides { display: inline-flex; gap: 0; margin-left: 4px; }
.sides .chip + .chip { border-left: 0; }
.duty { color: var(--accent); font-weight: normal; }
</style>
