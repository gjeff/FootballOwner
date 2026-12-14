<script setup lang="ts">
// Parts of a whole over the years, stacked (Jeff, Dec 14: the fan base by place and
// commitment on one chart). The height is the total; each band is one part, bottom first.
// Tap or hover a year to read the numbers, like the other trend charts.
import { computed, ref } from 'vue'

export interface StackedBand {
  label: string
  /** A CSS color. */
  color: string
  /** One value per year, in `years` order. */
  values: number[]
}

const props = defineProps<{ years: number[]; bands: StackedBand[]; format: (v: number) => string }>()

const W = 320
const H = 140
const side = 8
const top = 8
const bottom = 20
const plotW = W - side * 2
const plotH = H - top - bottom

const totals = computed(() => props.years.map((_, i) => props.bands.reduce((t, b) => t + (b.values[i] ?? 0), 0)))
const max = computed(() => Math.max(1, ...totals.value) * 1.08)
const stepX = computed(() => plotW / Math.max(props.years.length, 1))
const cx = (i: number) => side + stepX.value * (i + 0.5)
const cy = (v: number) => top + (1 - v / max.value) * plotH

/** Each band's polygon: its top edge left to right, then the band below's top edge back. */
const areas = computed(() => {
  const base = props.years.map(() => 0)
  return props.bands.map((b) => {
    const lower = [...base]
    const upper = base.map((v, i) => v + (b.values[i] ?? 0))
    upper.forEach((v, i) => (base[i] = v))
    // A single year still shows as a block.
    const xs = props.years.length === 1 ? [side, W - side] : props.years.map((_, i) => cx(i))
    const up = props.years.length === 1 ? [upper[0]!, upper[0]!] : upper
    const low = props.years.length === 1 ? [lower[0]!, lower[0]!] : lower
    const pts = [...xs.map((x, i) => `${x},${cy(up[i]!)}`), ...xs.map((x, i) => `${x},${cy(low[i]!)}`).reverse()]
    return { label: b.label, color: b.color, points: pts.join(' ') }
  })
})

const labelEvery = computed(() => Math.ceil(props.years.length / 8))
const yearLabel = (year: number) => (props.years.length > 6 ? `'${String(year).slice(2)}` : String(year))

const active = ref<number | null>(null)
const activeIndex = computed(() => (active.value !== null ? active.value : props.years.length - 1))
const readout = computed(() =>
  [...props.bands].reverse().map((b) => ({ label: b.label, color: b.color, text: props.format(b.values[activeIndex.value] ?? 0) })),
)
</script>

<template>
  <div class="stacked">
    <p v-if="years.length" class="readout">
      <strong>{{ years[activeIndex] }} · {{ format(totals[activeIndex] ?? 0) }}</strong>
      <span v-for="r in readout" :key="r.label"><i class="swatch" :style="{ background: r.color }" />{{ r.label }} {{ r.text }}</span>
    </p>
    <svg :viewBox="`0 0 ${W} ${H}`" class="chart" role="img" aria-label="Totals by year">
      <polygon v-for="a in areas" :key="a.label" :points="a.points" :style="{ fill: a.color }" class="band" />
      <g v-for="(y, i) in years" :key="y">
        <rect :x="side + stepX * i" :y="top" :width="stepX" :height="plotH" class="hit" :class="{ on: activeIndex === i && active !== null }" @mouseenter="active = i" @click="active = i" />
        <text v-if="i % labelEvery === 0 || i === years.length - 1" :x="cx(i)" :y="H - 6" class="axis">{{ yearLabel(y) }}</text>
      </g>
    </svg>
  </div>
</template>

<style scoped>
.stacked { display: grid; gap: 6px; }
.chart { width: 100%; height: auto; display: block; }
.band { stroke: var(--panel); stroke-width: 0.75; }
.axis { fill: var(--ink); opacity: 0.7; font-size: 8px; text-anchor: middle; }
.hit { fill: transparent; cursor: pointer; }
.hit.on { fill: var(--ink); fill-opacity: 0.08; }
.readout { margin: 0; display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 12px; align-items: center; }
.swatch { display: inline-block; width: 10px; height: 10px; margin-right: 4px; vertical-align: -1px; }
</style>
