<script setup lang="ts">
import { computed, ref } from 'vue'
import type { HistorySeason } from '@/engine/season/teamHistory'
import { ordinal } from '@/utils/format'

// A club's seasons as a line (Jeff, Dec 30): its winning percentage, or its place in the league
// with first at the top. A gold marker is a championship. Tap or hover a season to read it.
const props = defineProps<{ seasons: HistorySeason[]; by: 'pct' | 'rank' }>()

const W = 320
const H = 140
const left = 34
const right = 10
const top = 10
const bottom = 20
const plotW = W - left - right
const plotH = H - top - bottom

const points = computed(() => props.seasons.filter((x) => props.by === 'pct' || x.rank !== undefined))
const last = computed(() => Math.max(2, ...points.value.map((x) => x.teams)))
const y = (x: HistorySeason) => top + plotH * (props.by === 'pct' ? 1 - x.pct : (x.rank! - 1) / (last.value - 1))
const cx = (i: number) => (points.value.length === 1 ? left + plotW / 2 : left + (plotW * i) / (points.value.length - 1))
const lines = computed(() =>
  props.by === 'pct'
    ? [0, 0.5, 1].map((v) => ({ at: top + plotH * (1 - v), text: v === 1 ? '1.000' : v.toFixed(3).slice(1) }))
    : [1, Math.round((last.value + 1) / 2), last.value].map((v) => ({ at: top + (plotH * (v - 1)) / (last.value - 1), text: ordinal(v) })),
)
/** Few enough years that they don't touch, always with the latest. */
const every = computed(() => Math.max(1, Math.ceil(points.value.length / 7)))
const dated = (i: number) => (points.value.length - 1 - i) % every.value === 0
const active = ref<number | null>(null)
const shown = computed(() => points.value[active.value ?? -1] ?? points.value.at(-1))
const slot = computed(() => plotW / Math.max(1, points.value.length - 1))
const record = (x: HistorySeason) => `${x.wins}-${x.losses}${x.ties ? `-${x.ties}` : ''}`
</script>

<template>
  <div>
    <p v-if="shown" class="readout">
      <strong>{{ shown.year }}</strong> {{ record(shown) }}<template v-if="shown.rank">, {{ ordinal(shown.rank) }} of {{ shown.teams }}</template>
      <span v-if="shown.champion" class="gold">· ★ Champions</span>
      <span v-else-if="shown.conference">· Won the conference</span>
      <span v-else-if="shown.division">· Won the division</span>
    </p>
    <svg :viewBox="`0 0 ${W} ${H}`" role="img" :aria-label="by === 'pct' ? 'Winning percentage by season' : 'Place in the league by season'">
      <g v-for="l in lines" :key="l.text">
        <line :x1="left" :x2="W - right" :y1="l.at" :y2="l.at" class="grid" />
        <text :x="left - 4" :y="l.at + 3" class="axis">{{ l.text }}</text>
      </g>
      <polyline v-if="points.length > 1" :points="points.map((p, i) => `${cx(i)},${y(p)}`).join(' ')" class="line" />
      <g v-for="(p, i) in points" :key="p.year">
        <text v-if="dated(i)" :x="cx(i)" :y="H - 5" class="axis when">{{ p.year }}</text>
        <circle v-if="p.champion || points.length <= 40 || shown === p" :cx="cx(i)" :cy="y(p)" :r="p.champion ? 5 : 3" class="dot" :class="{ champion: p.champion, on: shown === p }" />
        <rect :x="cx(i) - slot / 2" :y="0" :width="slot" :height="H" class="hit" @mouseenter="active = i" @click="active = i" />
      </g>
    </svg>
  </div>
</template>

<style scoped>
.readout { display: flex; flex-wrap: wrap; gap: 0 8px; margin: 0 0 4px; font-size: 13px; min-height: 18px; }
.gold { color: var(--accent); }
svg { display: block; width: 100%; height: auto; }
.grid { stroke: var(--ink); stroke-opacity: 0.15; }
.axis { fill: var(--ink); opacity: 0.75; font-size: 9px; text-anchor: end; }
.axis.when { text-anchor: middle; }
.line { fill: none; stroke: var(--chart-2); stroke-width: 2; stroke-linejoin: round; }
.dot { fill: var(--chart-2); stroke: var(--panel); stroke-width: 1.5; }
.dot.on { stroke: var(--ink); }
.dot.champion { fill: var(--accent); }
.hit { fill: transparent; cursor: pointer; }
</style>
