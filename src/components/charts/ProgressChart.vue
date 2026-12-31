<script setup lang="ts">
import { computed, ref } from 'vue'
import type { ProgressPoint } from '@/engine/season/progress'
import { ordinal } from '@/utils/format'

// One measure over the years (Jeff, Dec 30), three ways: the amount against the range typical for
// owners at that point, the percentile among them, or the place in the league. Tap or hover a year.
const props = defineProps<{ points: ProgressPoint[]; by: 'amount' | 'percentile' | 'place'; format: (v: number) => string; label: string; average?: string }>()

const W = 320
const H = 160
const left = 44
const right = 10
const top = 10
const bottom = 20
const plotW = W - left - right
const plotH = H - top - bottom

const shownPoints = computed(() => props.points.filter((p) => props.by === 'amount' || (props.by === 'percentile' ? p.percentile !== undefined : p.place !== undefined)))
const cx = (i: number) => (shownPoints.value.length === 1 ? left + plotW / 2 : left + (plotW * i) / (shownPoints.value.length - 1))

function niceStep(range: number) {
  const raw = range / 3
  const mag = 10 ** Math.floor(Math.log10(Math.max(raw, 1e-9)))
  const n = raw / mag
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * mag
}
const scale = computed(() => {
  if (props.by === 'percentile') return { lines: [0, 50, 100].map((v) => ({ v, text: v === 50 ? 'Average' : String(v) })), y: (v: number) => top + plotH * (1 - v / 100) }
  if (props.by === 'place') {
    const last = Math.max(2, ...shownPoints.value.map((p) => p.of ?? 0))
    return { lines: [1, Math.round((last + 1) / 2), last].map((v) => ({ v, text: ordinal(v) })), y: (v: number) => top + (plotH * (v - 1)) / (last - 1) }
  }
  const all = shownPoints.value.flatMap((p) => [p.value, ...(p.typical ? [p.typical.low, p.typical.high] : [])])
  const [hi, lo] = [Math.max(0, ...all), Math.min(0, ...all)]
  const step = niceStep(hi - lo || 1)
  const [max, min] = [Math.ceil(hi / step - 1e-9) * step || step, Math.floor(lo / step + 1e-9) * step]
  const lines: { v: number; text: string }[] = []
  for (let v = min; v <= max + step / 2; v += step) lines.push({ v, text: props.format(Math.abs(v) < step / 1e6 ? 0 : v) })
  return { lines, y: (v: number) => top + (plotH * (max - v)) / (max - min) }
})
const at = (p: ProgressPoint) => scale.value.y(props.by === 'amount' ? p.value : props.by === 'percentile' ? p.percentile! : p.place!)
const path = (of: (p: ProgressPoint) => number) => shownPoints.value.map((p, i) => `${cx(i)},${of(p)}`).join(' ')
/** The typical range runs from the first year; it stops where the simulated owners do. */
const ranged = computed(() => (props.by === 'amount' ? shownPoints.value.flatMap((p, i) => (p.typical ? [{ i, t: p.typical }] : [])) : []))
const band = computed(() => {
  const r = ranged.value
  if (r.length < 2) return ''
  return [...r.map((x) => `${cx(x.i)},${scale.value.y(x.t.high)}`), ...[...r].reverse().map((x) => `${cx(x.i)},${scale.value.y(x.t.low)}`)].join(' ')
})
const middle = computed(() => ranged.value.map((x) => `${cx(x.i)},${scale.value.y(x.t.mid)}`).join(' '))

const every = computed(() => Math.max(1, Math.ceil(shownPoints.value.length / 7)))
const dated = (i: number) => (shownPoints.value.length - 1 - i) % every.value === 0
const active = ref<number | null>(null)
const shown = computed(() => shownPoints.value[active.value ?? -1] ?? shownPoints.value.at(-1))
const slot = computed(() => plotW / Math.max(1, shownPoints.value.length - 1))
</script>

<template>
  <div>
    <p v-if="shown" class="readout">
      <strong>{{ shown.year }}</strong>
      <span>{{ format(shown.value) }}</span>
      <span v-if="shown.percentile !== undefined">{{ ordinal(shown.percentile) }} percentile</span>
      <span v-if="shown.place">{{ ordinal(shown.place) }} of {{ shown.of }} teams</span>
      <span v-if="shown.typical" class="dim">Average {{ format(shown.typical.mid) }}</span>
    </p>
    <svg :viewBox="`0 0 ${W} ${H}`" role="img" :aria-label="`${label} by year`" @mouseleave="active = null">
      <polygon v-if="band" :points="band" class="band" />
      <g v-for="l in scale.lines" :key="l.v">
        <line :x1="left" :x2="W - right" :y1="scale.y(l.v)" :y2="scale.y(l.v)" class="grid" :class="{ key: by === 'percentile' && l.v === 50 }" />
        <text :x="left - 4" :y="scale.y(l.v) + 3" class="axis">{{ l.text }}</text>
      </g>
      <polyline v-if="ranged.length > 1" :points="middle" class="middle" />
      <polyline v-if="shownPoints.length > 1" :points="path(at)" class="line" />
      <line v-if="active !== null && shownPoints[active]" :x1="cx(active)" :x2="cx(active)" :y1="top" :y2="H - bottom" class="cross" />
      <g v-for="(p, i) in shownPoints" :key="p.year">
        <text v-if="dated(i)" :x="cx(i)" :y="H - 5" class="axis when">{{ p.year }}</text>
        <circle v-if="shownPoints.length <= 30 || shown === p" :cx="cx(i)" :cy="at(p)" r="3.5" class="dot" :class="{ on: shown === p }" />
        <rect :x="cx(i) - slot / 2" :y="0" :width="slot" :height="H" class="hit" @mouseenter="active = i" @click="active = i" />
      </g>
    </svg>
    <p v-if="by === 'amount' && ranged.length > 1" class="key-row">
      <span><i class="k-line" />{{ label }}</span>
      <span><i class="k-mid" />{{ average ?? 'Average' }}</span>
      <span><i class="k-band" />Middle half</span>
    </p>
  </div>
</template>

<style scoped>
.readout { display: flex; flex-wrap: wrap; gap: 0 10px; margin: 0 0 4px; font-size: 13px; min-height: 18px; }
.dim { opacity: 0.8; }
svg { display: block; width: 100%; height: auto; }
.grid { stroke: var(--ink); stroke-opacity: 0.12; }
.grid.key { stroke-opacity: 0.5; stroke-dasharray: 4 3; }
.axis { fill: var(--ink); opacity: 0.75; font-size: 9px; text-anchor: end; }
.axis.when { text-anchor: middle; }
.band { fill: var(--ink); fill-opacity: 0.13; }
.middle { fill: none; stroke: var(--ink); stroke-opacity: 0.65; stroke-width: 1.5; stroke-dasharray: 4 3; }
.line { fill: none; stroke: var(--chart-2); stroke-width: 2; stroke-linejoin: round; }
.cross { stroke: var(--ink); stroke-opacity: 0.35; }
.dot { fill: var(--chart-2); stroke: var(--panel); stroke-width: 1.5; }
.dot.on { stroke: var(--ink); }
.hit { fill: transparent; cursor: pointer; }
.key-row { display: flex; flex-wrap: wrap; gap: 4px 14px; margin: 4px 0 0; font-size: 12px; }
.key-row span { display: inline-flex; align-items: center; gap: 5px; }
.key-row i { display: inline-block; width: 16px; }
.k-line { height: 2px; background: var(--chart-2); }
.k-mid { height: 0; border-top: 2px dashed var(--ink); opacity: 0.65; }
.k-band { height: 9px; background: var(--ink); opacity: 0.2; }
</style>
