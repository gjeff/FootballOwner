<script setup lang="ts" generic="K extends string">
import { computed, ref, type Ref } from 'vue'
import DonutChart, { type DonutSlice } from '@/components/charts/DonutChart.vue'
import PixelDialog from '@/components/ui/PixelDialog.vue'
import type { CategoryLine } from '@/types/finance'
import { formatMoney, formatPercent, formatSignedMoney } from '@/utils/format'
import { CATEGORY_NOTES, CHART_COLORS } from './labels'

const props = defineProps<{
  kind: 'revenue' | 'expenses'
  keys: readonly K[]
  labels: Record<K, string>
  lines: Record<K, CategoryLine>
  /** Category explanations. Defaults to the franchise notes. */
  notes?: Record<string, string>
}>()

const total = computed(() => props.keys.reduce((t, k) => t + props.lines[k].projected, 0))

// Color follows the category's place in the full list, so hiding a category never repaints the rest.
const color = (k: K) => CHART_COLORS[Object.keys(props.labels).indexOf(k)] ?? 'var(--ink)'

const slices = computed<DonutSlice[]>(() =>
  props.keys.map((k) => ({ key: k, label: props.labels[k], value: props.lines[k].projected, color: color(k) })),
)

const selected = ref(null) as Ref<K | null>
const note = (k: K) => (props.notes ?? (CATEGORY_NOTES as Record<string, string>))[k] ?? ''
const detail = computed(() => (selected.value ? props.lines[selected.value] : null))

function variance(line: CategoryLine) {
  return line.expected === null ? null : line.projected - line.expected
}
// More revenue is good; more expense is bad.
function varianceClass(v: number | null) {
  if (!v) return ''
  return (props.kind === 'revenue' ? v > 0 : v < 0) ? 'good' : 'bad'
}
</script>

<template>
  <div class="breakdown">
    <div class="donut-wrap">
      <DonutChart
        :slices="slices"
        :center-label="kind === 'revenue' ? 'Revenue' : 'Expenses'"
        :center-value="formatMoney(total)"
        :selected-key="selected"
        @select="selected = $event as K"
      />
    </div>

    <ul class="rows">
      <li v-for="k in keys" :key="k">
        <button class="row-btn" @click="selected = k">
          <i class="sw" :style="{ background: color(k) }" />
          <span class="name">{{ labels[k] }}</span>
          <span class="pct">{{ total > 0 ? formatPercent(lines[k].projected / total) : '–' }}</span>
          <span class="amt">{{ formatMoney(lines[k].projected) }}</span>
        </button>
      </li>
    </ul>
    <p class="hint">Projected for the full year. Tap a category for detail.</p>
    <slot />

    <PixelDialog :open="selected !== null" :title="selected ? labels[selected] : ''" @close="selected = null">
      <template v-if="selected && detail">
        <p class="hint">{{ note(selected) }}</p>
        <ul class="details">
          <li>
            <span>Original expectation</span>
            <span>{{ detail.expected === null ? 'Set at year start' : formatMoney(detail.expected) }}</span>
          </li>
          <li><span>Actual to date</span><span>{{ formatMoney(detail.actualYtd) }}</span></li>
          <li><span>Forecast remaining</span><span>{{ formatMoney(detail.forecastRemaining) }}</span></li>
          <li class="strong"><span>Projected year-end</span><span>{{ formatMoney(detail.projected) }}</span></li>
          <li v-if="variance(detail) !== null">
            <span>Variance from expectation</span>
            <span :class="varianceClass(variance(detail))">{{ formatSignedMoney(variance(detail) ?? 0) }}</span>
          </li>
        </ul>
        <p v-if="detail.expected === null" class="hint">
          The original expectation is locked in when the Start of League Year ends, so you can compare
          the year against it.
        </p>
      </template>
      <template #footer>
        <button class="btn primary" @click="selected = null">Close</button>
      </template>
    </PixelDialog>
  </div>
</template>

<style scoped>
.breakdown { display: grid; grid-template-columns: 112px 1fr; gap: 8px 12px; align-items: center; }
.donut-wrap { width: 112px; }
.rows { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; }
.row-btn {
  width: 100%;
  min-height: 32px;
  display: grid;
  grid-template-columns: 10px 1fr auto auto;
  gap: 6px;
  align-items: center;
  padding: 2px 0;
  border: 0;
  background: transparent;
  color: var(--ink);
  font: inherit;
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}
.row-btn:active { background: var(--panel-light); }
.sw { width: 10px; height: 10px; display: inline-block; }
.name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pct { opacity: 0.7; font-variant-numeric: tabular-nums; }
.amt { min-width: 64px; text-align: right; font-variant-numeric: tabular-nums; }
.hint { grid-column: 1 / -1; margin: 0; font-size: 12px; opacity: 0.7; line-height: 1.4; }
.details .strong { font-weight: bold; }
.good { color: var(--good); }
.bad { color: var(--bad); }
</style>
