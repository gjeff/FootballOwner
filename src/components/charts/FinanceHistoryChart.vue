<script setup lang="ts">
import { computed, ref } from 'vue'
import { formatMoney } from '@/utils/format'

export interface HistoryPoint {
  year: number
  revenue: number
  expenses: number
  profit: number
  /** The current year, still a projection. Drawn faded. */
  projected?: boolean
}

const props = withDefaults(defineProps<{ points: HistoryPoint[]; netLabel?: string }>(), { netLabel: 'Profit' })

// Layout in viewBox units
const W = 320
const H = 150
const left = 46
const right = 6
const top = 8
const bottom = 20
const plotW = W - left - right
const plotH = H - top - bottom

/** Round up to 1, 2 or 5 x 10^n. */
function niceStep(range: number, ticks = 3) {
  const raw = range / ticks
  const mag = 10 ** Math.floor(Math.log10(Math.max(raw, 1e-9)))
  const n = raw / mag
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * mag
}

const scale = computed(() => {
  const values = props.points.flatMap((p) => [p.revenue, p.expenses, p.profit])
  const rawMax = Math.max(1, ...values)
  const rawMin = Math.min(0, ...values)
  const step = niceStep(rawMax - rawMin)
  const max = Math.ceil(rawMax / step) * step
  const min = Math.floor(rawMin / step) * step
  const y = (v: number) => top + ((max - v) / (max - min || 1)) * plotH
  const ticks: number[] = []
  for (let v = min; v <= max + step / 2; v += step) ticks.push(v)
  return { y, ticks }
})

const groupW = computed(() => plotW / Math.max(props.points.length, 1))
const barW = computed(() => Math.min(14, groupW.value * 0.32))
const cx = (i: number) => left + groupW.value * (i + 0.5)

/** A bar with 2-unit rounded corners on the end away from the baseline. */
function bar(x: number, value: number) {
  const { y } = scale.value
  const y0 = y(0)
  const y1 = y(value)
  const w = barW.value
  const h = Math.abs(y0 - y1)
  if (h < 0.5) return ''
  const rr = Math.min(2, h, w / 2)
  if (y1 < y0) {
    return `M${x} ${y0} V${y1 + rr} Q${x} ${y1} ${x + rr} ${y1} H${x + w - rr} Q${x + w} ${y1} ${x + w} ${y1 + rr} V${y0} Z`
  }
  return `M${x} ${y0} V${y1 - rr} Q${x} ${y1} ${x + rr} ${y1} H${x + w - rr} Q${x + w} ${y1} ${x + w} ${y1 - rr} V${y0} Z`
}

const bars = computed(() =>
  props.points.map((p, i) => {
    const gap = 1 // with the 1-unit stroke, about 2px between the pair
    return {
      ...p,
      revenuePath: bar(cx(i) - barW.value - gap, p.revenue),
      expensesPath: bar(cx(i) + gap, p.expenses),
    }
  }),
)

const profitLine = computed(() => props.points.map((p, i) => `${cx(i)},${scale.value.y(p.profit)}`).join(' '))

const yearLabel = (year: number) => (props.points.length > 6 ? `'${String(year).slice(2)}` : String(year))

// Tap or hover a year to read its numbers. Defaults to the most recent year.
const active = ref<number | null>(null)
const readout = computed(() => props.points[active.value ?? props.points.length - 1] ?? null)
</script>

<template>
  <div class="history">
    <p v-if="readout" class="readout">
      <strong>{{ readout.year }}{{ readout.projected ? ' (projected)' : '' }}</strong>
      <span><i class="sw rev" />{{ formatMoney(readout.revenue) }}</span>
      <span><i class="sw exp" />{{ formatMoney(readout.expenses) }}</span>
      <span :class="readout.profit < 0 ? 'bad' : 'good'">{{ netLabel }} {{ formatMoney(readout.profit) }}</span>
    </p>

    <svg :viewBox="`0 0 ${W} ${H}`" class="chart" role="img" :aria-label="`Revenue, expenses and ${netLabel.toLowerCase()} by year`">
      <g class="grid">
        <template v-for="t in scale.ticks" :key="t">
          <line :x1="left" :x2="W - right" :y1="scale.y(t)" :y2="scale.y(t)" :class="{ zero: t === 0 }" />
          <text :x="left - 4" :y="scale.y(t) + 3" class="axis">{{ formatMoney(t) }}</text>
        </template>
      </g>

      <g v-for="(b, i) in bars" :key="b.year" :class="{ projected: b.projected }">
        <rect
          :x="left + groupW * i"
          :y="top"
          :width="groupW"
          :height="plotH"
          class="hit"
          :class="{ on: active === i }"
          @mouseenter="active = i"
          @click="active = i"
        />
        <path :d="b.revenuePath" class="bar rev" />
        <path :d="b.expensesPath" class="bar exp" />
        <text :x="cx(i)" :y="H - 6" class="axis year">{{ yearLabel(b.year) }}{{ b.projected ? '*' : '' }}</text>
      </g>

      <polyline v-if="points.length > 1" :points="profitLine" class="profit" />
      <circle
        v-for="(p, i) in points"
        :key="`m${p.year}`"
        :cx="cx(i)"
        :cy="scale.y(p.profit)"
        r="3.5"
        class="marker"
        :class="{ projected: p.projected }"
      />
    </svg>

    <div class="legend">
      <span><i class="sw rev" />Revenue</span>
      <span><i class="sw exp" />Expenses</span>
      <span><i class="sw line" />{{ netLabel }}</span>
      <span v-if="points.some((p) => p.projected)" class="note">* projected</span>
    </div>
  </div>
</template>

<style scoped>
.history { display: grid; gap: 6px; }
.chart { width: 100%; height: auto; display: block; }
.grid line { stroke: var(--ink); stroke-opacity: 0.12; stroke-width: 1; }
.grid line.zero { stroke-opacity: 0.5; }
.axis { fill: var(--ink); opacity: 0.7; font-size: 8px; text-anchor: end; }
.axis.year { text-anchor: middle; }
.hit { fill: transparent; cursor: pointer; }
.hit.on { fill: var(--ink); fill-opacity: 0.06; }
.bar { stroke: var(--panel); stroke-width: 1; }
.bar.rev { fill: var(--chart-2); }
.bar.exp { fill: var(--chart-1); }
.projected .bar { opacity: 0.45; }
.profit { fill: none; stroke: var(--ink); stroke-width: 2; stroke-linejoin: round; }
.marker { fill: var(--ink); stroke: var(--panel); stroke-width: 2; }
.marker.projected { fill: var(--panel); stroke: var(--ink); stroke-width: 1.5; }

.readout { margin: 0; display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 12px; align-items: center; }
.legend { display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 12px; opacity: 0.85; }
.sw { display: inline-block; width: 10px; height: 10px; margin-right: 4px; vertical-align: -1px; }
.sw.rev { background: var(--chart-2); }
.sw.exp { background: var(--chart-1); }
.sw.line { height: 2px; vertical-align: 3px; background: var(--ink); }
.note { opacity: 0.7; }
.good { color: var(--good); }
.bad { color: var(--bad); }
</style>
