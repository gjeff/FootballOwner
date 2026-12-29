<script setup lang="ts">
// Which of a game's two teams is shown: away first, as everywhere on the game screen.
defineProps<{ names: [string, string] }>()
const team = defineModel<0 | 1>({ required: true })
</script>

<template>
  <div class="tabs" role="tablist">
    <button v-for="t in [1, 0] as const" :key="t" class="btn small" role="tab" :class="{ active: team === t }" :aria-selected="team === t" @click="team = t">{{ names[t] }}</button>
  </div>
</template>

<style scoped>
.tabs { display: flex; gap: 4px; }
.tabs .btn.active { background: var(--accent); color: var(--panel); }
</style>
