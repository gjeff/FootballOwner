<script setup lang="ts">
import { computed } from 'vue'

// DEV ONLY: one number by year for up to a few runs, the middle half of the teams for the last of
// them, and real life where it's known. Tap a year to pick it.
export interface LabLine { label: string; color: string; points: { year: number; value: number; low?: number; high?: number }[] }
const props = defineProps<{ lines: LabLine[]; real: { year: number; value: number }[]; format: (v: number) => string; year: number | null }>()
const emit = defineEmits<{ pick: [year: number] }>()

const W = 320
const H = 170
const left = 46
const right = 14
const top = 8
const bottom = 20
const years = computed(() => [...new Set(props.lines.flatMap((l) => l.points.map((p) => p.year)))].sort((a, b) => a - b))
const slot = computed(() => (W - left - right) / Math.max(1, years.value.length - 1))
const cx = (year: number) => (years.value.length < 2 ? left + (W - left - right) / 2 : left + slot.value * (year - years.value[0]!))
const reals = computed(() => props.real.filter((r) => r.year >= years.value[0]! && r.year <= years.value.at(-1)!))
const band = computed(() => (props.lines.at(-1)?.points ?? []).filter((p) => p.low !== undefined))

const scale = computed(() => {
  const all = [...props.lines.flatMap((l) => l.points.map((p) => p.value)), ...band.value.flatMap((p) => [p.low!, p.high!]), ...reals.value.map((r) => r.value)]
  const [lo, hi] = [Math.min(0, ...all), Math.max(0, ...all)]
  const raw = (hi - lo || 1) / 4
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((x) => x * mag).find((x) => x >= raw - mag / 1e9)!
  const [min, max] = [Math.floor(lo / step + 1e-9) * step, Math.ceil(hi / step - 1e-9) * step || step]
  const ticks: number[] = []
  for (let v = min; v <= max + step / 2; v += step) ticks.push(Math.abs(v) < step / 1e6 ? 0 : v)
  return { ticks, y: (v: number) => top + ((H - top - bottom) * (max - v)) / (max - min) }
})
const path = (l: LabLine) => l.points.map((p) => `${cx(p.year)},${scale.value.y(p.value)}`).join(' ')
const area = computed(() => [...band.value.map((p) => `${cx(p.year)},${scale.value.y(p.high!)}`), ...[...band.value].reverse().map((p) => `${cx(p.year)},${scale.value.y(p.low!)}`)].join(' '))
const every = computed(() => Math.max(1, Math.ceil(years.value.length / 7)))
</script>

<template>
  <svg :viewBox="`0 0 ${W} ${H}`" role="img" aria-label="By year">
    <polygon v-if="band.length > 1" :points="area" :fill="lines.at(-1)!.color" class="band" />
    <g v-for="t in scale.ticks" :key="t">
      <line :x1="left" :x2="W - right" :y1="scale.y(t)" :y2="scale.y(t)" class="grid" :class="{ zero: t === 0 }" />
      <text :x="left - 4" :y="scale.y(t) + 3" class="axis">{{ format(t) }}</text>
    </g>
    <line v-if="year !== null" :x1="cx(year)" :x2="cx(year)" :y1="top" :y2="H - bottom" class="cross" />
    <template v-for="l in lines" :key="l.label">
      <polyline v-if="l.points.length > 1" :points="path(l)" :stroke="l.color" class="line" />
      <template v-for="p in l.points" :key="p.year"><circle v-if="p.year === year || l.points.length === 1" :cx="cx(p.year)" :cy="scale.y(p.value)" r="3.5" :fill="l.color" class="dot" /></template>
    </template>
    <path v-for="r in reals" :key="r.year" :d="`M${cx(r.year)},${scale.y(r.value) - 5} l5,5 l-5,5 l-5,-5 z`" class="real" />
    <template v-for="(y, i) in years" :key="y">
      <text v-if="(years.length - 1 - i) % every === 0" :x="cx(y)" :y="H - 5" class="axis when">{{ y }}</text>
      <rect :x="cx(y) - slot / 2" :y="0" :width="Math.max(4, slot)" :height="H" class="hit" @click="emit('pick', y)" />
    </template>
  </svg>
</template>

<style scoped>
svg { display: block; width: 100%; height: auto; }
.grid { stroke: var(--ink); stroke-opacity: 0.12; }
.grid.zero { stroke-opacity: 0.4; }
.axis { fill: var(--ink); opacity: 0.75; font-size: 9px; text-anchor: end; }
.axis.when { text-anchor: middle; }
.band { fill-opacity: 0.18; }
.line { fill: none; stroke-width: 2; stroke-linejoin: round; }
.dot { stroke: var(--panel); stroke-width: 1.5; }
.cross { stroke: var(--ink); stroke-opacity: 0.35; }
.real { fill: var(--ink); stroke: var(--panel); stroke-width: 1; }
.hit { fill: transparent; cursor: pointer; }
</style>
