<script setup lang="ts">
// One series over the years: a line with markers, tap or hover a year to read it.
// The current year can be included as a projection (hollow marker, dashed segment).
import { computed, ref } from 'vue'

export interface TrendPoint {
  year: number
  value: number
  projected?: boolean
}

const props = withDefaults(
  defineProps<{
    points: TrendPoint[]
    /** Names the series; there is no legend for a single line. */
    label: string
    format: (v: number) => string
    /** Start the axis at zero (amounts) rather than fitting the data (percentages). */
    fromZero?: boolean
  }>(),
  { fromZero: true },
)

const W = 320
const H = 130
const left = 46
const right = 8
const top = 8
const bottom = 20
const plotW = W - left - right
const plotH = H - top - bottom

function niceStep(range: number, ticks = 3) {
  const raw = range / ticks
  const mag = 10 ** Math.floor(Math.log10(Math.max(raw, 1e-9)))
  const n = raw / mag
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * mag
}

const scale = computed(() => {
  const values = props.points.map((p) => p.value)
  const hi = Math.max(...values, props.fromZero ? 0 : -Infinity)
  const lo = props.fromZero ? Math.min(0, ...values) : Math.min(...values)
  const span = hi - lo || Math.abs(hi) || 1
  const step = niceStep(span)
  const max = Math.ceil(hi / step) * step || step
  const min = Math.floor(lo / step) * step
  const y = (v: number) => top + ((max - v) / (max - min || 1)) * plotH
  const ticks: number[] = []
  for (let v = min; v <= max + step / 2; v += step) ticks.push(v)
  return { y, ticks }
})

const stepX = computed(() => plotW / Math.max(props.points.length, 1))
const cx = (i: number) => left + stepX.value * (i + 0.5)

const solid = computed(() =>
  props.points
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => !p.projected)
    .map(({ p, i }) => `${cx(i)},${scale.value.y(p.value)}`)
    .join(' '),
)
/** Dashed link from the last completed year to the projection. */
const dashed = computed(() => {
  const n = props.points.length
  const last = props.points[n - 1]
  const prev = props.points[n - 2]
  if (!last?.projected || !prev) return ''
  return `${cx(n - 2)},${scale.value.y(prev.value)} ${cx(n - 1)},${scale.value.y(last.value)}`
})

const labelEvery = computed(() => Math.ceil(props.points.length / 8))
const yearLabel = (year: number) => (props.points.length > 6 ? `'${String(year).slice(2)}` : String(year))

const active = ref<number | null>(null)
const readout = computed(() => props.points[active.value ?? props.points.length - 1] ?? null)
</script>

<template>
  <div class="trend">
    <p v-if="readout" class="readout">
      <strong>{{ readout.year }}{{ readout.projected ? ' (projected)' : '' }}</strong>
      <span>{{ label }} {{ format(readout.value) }}</span>
    </p>
    <svg :viewBox="`0 0 ${W} ${H}`" class="chart" role="img" :aria-label="`${label} by year`">
      <g class="grid">
        <template v-for="t in scale.ticks" :key="t">
          <line :x1="left" :x2="W - right" :y1="scale.y(t)" :y2="scale.y(t)" :class="{ zero: t === 0 }" />
          <text :x="left - 4" :y="scale.y(t) + 3" class="axis">{{ format(t) }}</text>
        </template>
      </g>
      <g v-for="(p, i) in points" :key="p.year">
        <rect :x="left + stepX * i" :y="top" :width="stepX" :height="plotH" class="hit" :class="{ on: active === i }" @mouseenter="active = i" @click="active = i" />
        <text v-if="i % labelEvery === 0 || i === points.length - 1" :x="cx(i)" :y="H - 6" class="axis year">{{ yearLabel(p.year) }}{{ p.projected ? '*' : '' }}</text>
      </g>
      <polyline v-if="solid.includes(' ')" :points="solid" class="line" />
      <polyline v-if="dashed" :points="dashed" class="line dash" />
      <circle
        v-for="(p, i) in points"
        :key="`m${p.year}`"
        :cx="cx(i)"
        :cy="scale.y(p.value)"
        r="4"
        class="marker"
        :class="{ projected: p.projected, on: active === i }"
      />
    </svg>
    <p v-if="points.some((p) => p.projected)" class="note">* projected</p>
  </div>
</template>

<style scoped>
.trend { display: grid; gap: 6px; }
.chart { width: 100%; height: auto; display: block; }
.grid line { stroke: var(--ink); stroke-opacity: 0.12; stroke-width: 1; }
.grid line.zero { stroke-opacity: 0.5; }
.axis { fill: var(--ink); opacity: 0.7; font-size: 8px; text-anchor: end; }
.axis.year { text-anchor: middle; }
.hit { fill: transparent; cursor: pointer; }
.hit.on { fill: var(--ink); fill-opacity: 0.06; }
.line { fill: none; stroke: var(--chart-2); stroke-width: 2; stroke-linejoin: round; }
.line.dash { stroke-dasharray: 3 3; }
.marker { fill: var(--chart-2); stroke: var(--panel); stroke-width: 2; }
.marker.projected { fill: var(--panel); stroke: var(--chart-2); stroke-width: 1.5; }
.readout { margin: 0; display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 12px; }
.note { margin: 0; font-size: 12px; opacity: 0.7; }
</style>
