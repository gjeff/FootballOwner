<!-- components/HorizontalStatBars.vue -->
<script setup lang="ts">
export interface StatItem {
  label: string
  value: number
}

withDefaults(
  defineProps<{
    stats?: StatItem[]
    categories?: string[]
    colors?: string[]
    maxValue?: number
  }>(),
  {
    colors: () => ['#f59e0b', '#3b82f6', '#10b981', '#ef4444'],
    maxValue: 10
  }
)
</script>

<template>
  <!-- Mode 1: Header Legend (when `categories` is passed) -->
  <div v-if="categories?.length" class="header-diagram">
    <div v-for="(label, i) in categories" :key="label" class="diagram-row">
      <span class="diagram-line" :style="{ backgroundColor: colors[i % colors.length] }" />
      <span class="diagram-label" :style="{ color: colors[i % colors.length] }">{{ label }}</span>
    </div>
  </div>

  <!-- Mode 2: Horizontal Bars (when `stats` is passed) -->
  <div v-else-if="stats?.length" class="mini-bars-horizontal">
    <div
      v-for="(stat, i) in stats"
      :key="stat.label"
      class="h-bar-track"
      :title="`${stat.label}: ${stat.value}/${maxValue}`"
    >
      <div
        class="h-bar-fill"
        :style="{
          width: `${Math.min(100, Math.max(0, (stat.value / maxValue) * 100))}%`,
          backgroundColor: colors[i % colors.length]
        }"
      />
    </div>
  </div>
</template>

<style scoped>
/* Header Legend Diagram */
.header-diagram {
  display: inline-flex;
  flex-direction: column;
  gap: 0px;
  padding: 2px 6px;
  background: rgba(0, 0, 0, 0.35);
  border: 1px solid var(--ink);
  flex-shrink: 0;
}

.diagram-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.diagram-line {
  width: 22px;
  height: 4px;
  flex-shrink: 0;
}

.diagram-label {
  font-size: 9px;
  line-height: 1;
  font-weight: bold;
}

/* 4 Horizontal Equalizer Bars */
.mini-bars-horizontal {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 3px;
  width: 72px;
  padding: 3px;
  background: rgba(0, 0, 0, 0.4);
  border: 1px solid var(--ink);
  flex-shrink: 0;
}

.h-bar-track {
  width: 100%;
  height: 4px;
  background: rgba(255, 255, 255, 0.1);
  display: flex;
  align-items: center;
}

.h-bar-fill {
  height: 100%;
  transition: width 0.2s ease;
}
</style>
