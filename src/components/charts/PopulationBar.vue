<script setup lang="ts">
import { computed, ref } from 'vue'
import PixelDialog from '@/components/ui/PixelDialog.vue'
import { formatNumber, formatPercent } from '@/utils/format'

// One stacked horizontal bar for a whole population. Each person is counted once, in their
// most committed band: the gray remainder on the left is everyone else, and the most devoted
// fans are on the right. Tap it for the numbers.

export interface PopulationRow {
  label: string
  value: number
}

export interface PopulationLevel extends PopulationRow {
  /** What the dialog lists for this level, when it isn't the inclusive value (casual fans alone, say). */
  count?: number
}

const props = defineProps<{
  title: string
  population: number
  /**
   * Inclusive counts, least committed first, each part of the one before it (sports fans
   * include football fans, and so on). The bar draws the differences.
   */
  levels: PopulationLevel[]
  /** Label for the remainder: the population outside the first level. */
  remainder: string
  /** Worked-out figures, listed after a gap in the dialog only. */
  notes?: PopulationRow[]
}>()

const COLORS = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-6)']
const open = ref(false)

const pct = (v: number) => (props.population > 0 ? Math.max(0, (v / props.population) * 100) : 0)
const colorOf = (i: number) => COLORS[i % COLORS.length]

/** Left to right: the remainder, then each level less the next. */
const bands = computed(() => {
  const ls = props.levels
  const rest = { label: props.remainder, width: pct(props.population - (ls[0]?.value ?? 0)), color: 'var(--chart-gray)' }
  return [rest, ...ls.map((l, i) => ({ label: l.label, width: pct(l.value - (ls[i + 1]?.value ?? 0)), color: colorOf(i) }))]
})
const share = (v: number) => {
  if (props.population <= 0) return '–'
  const f = v / props.population
  return formatPercent(f, f < 0.01 ? 2 : 1)
}
</script>

<template>
  <button class="pop-bar" type="button" :aria-label="`${title}: show numbers`" @click="open = true">
    <span class="title">{{ title }} <small>{{ formatNumber(population) }}</small></span>
    <span class="track">
      <span v-for="b in bands" :key="b.label" class="band" :style="{ width: `${b.width}%`, background: b.color }" />
    </span>
    <span class="legend">
      <span v-for="b in bands" :key="b.label"><i :style="{ background: b.color }" />{{ b.label }}</span>
    </span>
  </button>

  <PixelDialog :open="open" :title="title" @close="open = false">
    <ul class="details">
      <li><span>Population</span><span>{{ formatNumber(population) }}</span></li>
      <li v-for="(l, i) in levels" :key="l.label">
        <span><i class="swatch" :style="{ background: colorOf(i) }" />{{ l.label }}</span>
        <span>{{ formatNumber(l.count ?? l.value) }} <small>({{ share(l.count ?? l.value) }})</small></span>
      </li>
    </ul>
    <ul v-if="notes?.length" class="details notes">
      <li v-for="n in notes" :key="n.label">
        <span>{{ n.label }}</span>
        <span>{{ formatNumber(n.value) }} <small>({{ share(n.value) }})</small></span>
      </li>
    </ul>
    <template #footer>
      <button class="btn" @click="open = false">Close</button>
    </template>
  </PixelDialog>
</template>

<style scoped>
.pop-bar {
  display: grid; gap: 4px; width: 100%; margin-block: 4px; padding: 0; border: 0; background: none;
  color: inherit; font: inherit; text-align: left; cursor: pointer;
}
.title { font-size: 12px; text-transform: uppercase; }
.title small { opacity: 0.7; text-transform: none; }
.track { display: flex; height: 16px; overflow: hidden; }
.band { display: block; height: 100%; flex: none; }
.legend { display: flex; flex-wrap: wrap; gap: 4px 10px; font-size: 11px; opacity: 0.85; }
.legend i, .swatch { display: inline-block; width: 8px; height: 8px; margin-right: 4px; vertical-align: middle; }
.notes { margin-top: 12px; }
small { opacity: 0.7; }
</style>
