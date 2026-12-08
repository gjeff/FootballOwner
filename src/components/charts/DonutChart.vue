<script setup lang="ts">
import { computed } from 'vue'

export interface DonutSlice {
  key: string
  label: string
  value: number
  /** A CSS color, normally one of the --chart-N variables, in fixed order. */
  color: string
}

const props = defineProps<{
  slices: DonutSlice[]
  /** Shown in the hole. */
  centerLabel?: string
  centerValue?: string
  selectedKey?: string | null
}>()

const emit = defineEmits<{ select: [key: string] }>()

const R = 46
const r = 30
const C = 50

const total = computed(() => props.slices.reduce((t, s) => t + Math.max(0, s.value), 0))

function point(radius: number, angle: number) {
  // 0 = 12 o'clock, clockwise
  return [C + radius * Math.sin(angle), C - radius * Math.cos(angle)] as const
}

function arc(a0: number, a1: number): string {
  // A full ring can't be one arc, so split it.
  if (a1 - a0 >= 2 * Math.PI - 1e-6) return arc(0, Math.PI) + ' ' + arc(Math.PI, 2 * Math.PI)
  const large = a1 - a0 > Math.PI ? 1 : 0
  const [x0, y0] = point(R, a0)
  const [x1, y1] = point(R, a1)
  const [x2, y2] = point(r, a1)
  const [x3, y3] = point(r, a0)
  return `M${x0} ${y0} A${R} ${R} 0 ${large} 1 ${x1} ${y1} L${x2} ${y2} A${r} ${r} 0 ${large} 0 ${x3} ${y3} Z`
}

const paths = computed(() => {
  if (total.value <= 0) return []
  let angle = 0
  return props.slices
    .filter((s) => s.value > 0)
    .map((s) => {
      const sweep = (s.value / total.value) * 2 * Math.PI
      const d = arc(angle, angle + sweep)
      angle += sweep
      return { ...s, d, share: s.value / total.value }
    })
})

const ariaLabel = computed(() =>
  props.slices.map((s) => `${s.label} ${total.value ? Math.round((s.value / total.value) * 100) : 0}%`).join(', '),
)
</script>

<template>
  <svg viewBox="0 0 100 100" class="donut" role="img" :aria-label="ariaLabel">
    <circle v-if="!paths.length" :cx="C" :cy="C" :r="(R + r) / 2" fill="none" class="empty" :stroke-width="R - r" />
    <path
      v-for="p in paths"
      :key="p.key"
      :d="p.d"
      :fill="p.color"
      class="slice"
      :class="{ dim: selectedKey && selectedKey !== p.key }"
      @click="emit('select', p.key)"
    >
      <title>{{ p.label }}: {{ Math.round(p.share * 100) }}%</title>
    </path>
    <text v-if="centerLabel" :x="C" :y="C - 3" class="center-label">{{ centerLabel }}</text>
    <text v-if="centerValue" :x="C" :y="C + 9" class="center-value">{{ centerValue }}</text>
  </svg>
</template>

<style scoped>
.donut { width: 100%; height: auto; display: block; overflow: visible; }
/* The surface-colored stroke is the 2px gap between slices. */
.slice { stroke: var(--panel); stroke-width: 1.5; cursor: pointer; transition: opacity 0.15s; }
.slice.dim { opacity: 0.35; }
.empty { stroke: var(--shadow); }
.center-label { fill: var(--ink); opacity: 0.7; font-size: 7px; text-anchor: middle; text-transform: uppercase; }
.center-value { fill: var(--ink); font-size: 10px; font-weight: bold; text-anchor: middle; }
</style>
