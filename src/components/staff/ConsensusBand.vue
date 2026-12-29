<script setup lang="ts">
import type { BandRow } from '@/engine/staff/view'

// One Industry Consensus estimate as a band on the 1-100 scale (General Management & Coaching
// §3, §7; Jeff Dec 13: bands, not "62 ± 8"), with the middle as a number (Dec 29). The wider the band, the less the industry knows.
// With `showHire`, the band at hiring time is drawn faintly behind it.
defineProps<{ row: BandRow; showHire?: boolean }>()
</script>

<template>
  <div class="band-row">
    <span class="label">{{ row.label }}</span>
    <div class="track" :aria-label="`${row.label}: about ${Math.round(row.value)}`">
      <div v-if="showHire && row.atHire" class="hire" :style="{ left: `${row.atHire.low}%`, width: `${row.atHire.high - row.atHire.low}%` }" />
      <div class="band" :style="{ left: `${row.low}%`, width: `${Math.max(1, row.high - row.low)}%` }" />
      <div class="mid" :style="{ left: `${row.value}%` }" />
    </div>
    <span class="value">{{ Math.round(row.value) }}</span>
  </div>
</template>

<style scoped>
.band-row { display: grid; grid-template-columns: minmax(110px, 42%) 1fr 22px; gap: 8px; align-items: center; font-size: 12px; }
.label { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; opacity: 0.9; }
.track { position: relative; height: 10px; background: rgba(255, 255, 255, 0.08); }
.band { position: absolute; top: 1px; bottom: 1px; background: var(--chart-2); opacity: 0.85; }
.hire { position: absolute; top: -2px; bottom: -2px; border: 1px dashed rgba(255, 255, 255, 0.45); }
.mid { position: absolute; top: -2px; bottom: -2px; width: 2px; margin-left: -1px; background: var(--ink); }
.value { text-align: right; font-variant-numeric: tabular-nums; opacity: 0.85; }
</style>
