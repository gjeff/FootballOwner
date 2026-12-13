<script setup lang="ts">
import type { Spectrum } from '@/engine/staff/view'

// A known characteristic on a spectrum (specialty, tendencies): a marker between two ends.
defineProps<{ item: Spectrum }>()
</script>

<template>
  <div class="spectrum">
    <div class="top"><span class="label">{{ item.label }}</span><span class="reading">{{ item.reading }}</span></div>
    <div class="track"><div class="dot" :style="{ left: `${item.value}%` }" /></div>
    <div class="ends"><span>{{ item.left }}</span><span>{{ item.right }}</span></div>
  </div>
</template>

<style scoped>
.spectrum { display: grid; gap: 2px; font-size: 12px; }
.top { display: flex; justify-content: space-between; }
.label { opacity: 0.9; }
.reading { color: var(--accent); }
.track { position: relative; height: 4px; background: rgba(255, 255, 255, 0.15); margin: 4px 0; }
.dot { position: absolute; top: -4px; width: 12px; height: 12px; margin-left: -6px; background: var(--accent); }
.ends { display: flex; justify-content: space-between; font-size: 10px; opacity: 0.6; text-transform: uppercase; }
</style>
