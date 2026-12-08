<script setup lang="ts">
// Several series on one fixed scale (0-100 by default), so their movements compare honestly:
// no per-line stretching and no value axis, just direction. Tap or hover a year to read the
// raw values. A series' last point may be a projection (hollow marker, dashed segment).
import { computed, ref } from 'vue'

export interface MultiTrendPoint {
  year: number
  value: number
  projected?: boolean
}

export interface MultiTrendSeries {
  label: string
  /** A CSS color, e.g. 'var(--chart-1)'. */
  color: string
  points: MultiTrendPoint[]
  format: (v: number) => string
}

const props = withDefaults(defineProps<{ series: MultiTrendSeries[]; min?: number; max?: number }>(), { min: 0, max: 100 })

const W = 320
const H = 130
const side = 8
const top = 8
const bottom = 20
const plotW = W - side * 2
const plotH = H - top - bottom

const years = computed(() => [...new Set(props.series.flatMap((s) => s.points.map((p) => p.year)))].sort((a, b) => a - b))
const stepX = computed(() => plotW / Math.max(years.value.length, 1))
const cx = (year: number) => side + stepX.value * (years.value.indexOf(year) + 0.5)
const cy = (v: number) => {
  const t = (Math.min(props.max, Math.max(props.min, v)) - props.min) / (props.max - props.min || 1)
  return top + (1 - t) * plotH
}
const grid = computed(() => [0.25, 0.5, 0.75].map((f) => props.min + f * (props.max - props.min)))

function lines(points: MultiTrendPoint[]) {
  const done = points.filter((p) => !p.projected)
  const solid = done.map((p) => `${cx(p.year)},${cy(p.value)}`).join(' ')
  const last = points.at(-1)
  const prev = done.at(-1)
  const dashed = last?.projected && prev ? `${cx(prev.year)},${cy(prev.value)} ${cx(last.year)},${cy(last.value)}` : ''
  return { solid, dashed }
}

const labelEvery = computed(() => Math.ceil(years.value.length / 8))
const yearLabel = (year: number) => (years.value.length > 6 ? `'${String(year).slice(2)}` : String(year))

const active = ref<number | null>(null)
// Until a year is picked, show the latest one every series has a completed value for
// (a projected current year usually has only some of them).
const latestComplete = computed(() =>
  [...years.value].reverse().find((y) => props.series.every((s) => s.points.some((p) => p.year === y && !p.projected))),
)
const activeYear = computed(() => active.value ?? latestComplete.value ?? years.value.at(-1) ?? null)
const readout = computed(() =>
  props.series.map((s) => {
    const p = s.points.find((x) => x.year === activeYear.value)
    return { label: s.label, color: s.color, text: p ? s.format(p.value) + (p.projected ? '*' : '') : '—' }
  }),
)
const anyProjected = computed(() => props.series.some((s) => s.points.some((p) => p.projected)))
</script>

<template>
  <div class="multi">
    <p v-if="activeYear !== null" class="readout">
      <strong>{{ activeYear }}</strong>
      <span v-for="r in readout" :key="r.label"><i class="swatch" :style="{ background: r.color }" />{{ r.label }} {{ r.text }}</span>
    </p>
    <svg :viewBox="`0 0 ${W} ${H}`" class="chart" role="img" aria-label="Trends by year">
      <line v-for="g in grid" :key="g" :x1="side" :x2="W - side" :y1="cy(g)" :y2="cy(g)" class="grid" />
      <g v-for="(y, i) in years" :key="y">
        <rect :x="side + stepX * i" :y="top" :width="stepX" :height="plotH" class="hit" :class="{ on: active === y }" @mouseenter="active = y" @click="active = y" />
        <text v-if="i % labelEvery === 0 || i === years.length - 1" :x="cx(y)" :y="H - 6" class="axis">{{ yearLabel(y) }}</text>
      </g>
      <g v-for="s in series" :key="s.label" :style="{ '--c': s.color }">
        <polyline v-if="lines(s.points).solid.includes(' ')" :points="lines(s.points).solid" class="line" />
        <polyline v-if="lines(s.points).dashed" :points="lines(s.points).dashed" class="line dash" />
        <circle v-for="p in s.points" :key="p.year" :cx="cx(p.year)" :cy="cy(p.value)" r="3" class="marker" :class="{ projected: p.projected }" />
      </g>
    </svg>
    <p v-if="anyProjected" class="note">* projected</p>
  </div>
</template>

<style scoped>
.multi { display: grid; gap: 6px; }
.chart { width: 100%; height: auto; display: block; }
.grid { stroke: var(--ink); stroke-opacity: 0.12; stroke-width: 1; }
.axis { fill: var(--ink); opacity: 0.7; font-size: 8px; text-anchor: middle; }
.hit { fill: transparent; cursor: pointer; }
.hit.on { fill: var(--ink); fill-opacity: 0.06; }
.line { fill: none; stroke: var(--c); stroke-width: 2; stroke-linejoin: round; }
.line.dash { stroke-dasharray: 3 3; }
.marker { fill: var(--c); stroke: var(--panel); stroke-width: 1.5; }
.marker.projected { fill: var(--panel); stroke: var(--c); }
.readout { margin: 0; display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 12px; align-items: center; }
.swatch { display: inline-block; width: 10px; height: 10px; margin-right: 4px; vertical-align: -1px; }
.note { margin: 0; font-size: 12px; opacity: 0.7; }
</style>
