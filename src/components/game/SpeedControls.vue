<script setup lang="ts">
import { GAME_SPEEDS, type GameSpeed } from '@/services/settingsStorage'

// Slow to 4x, and Skip: shared by the game screen and Play Next X Weeks.
defineProps<{ speed: GameSpeed; canSkip: boolean }>()
const emit = defineEmits<{ speed: [s: GameSpeed]; skip: [] }>()
const label = (s: GameSpeed) => (s < 1 ? 'Slow' : `${s}x`)
</script>

<template>
  <div class="speeds" role="group" aria-label="Speed">
    <button v-for="s in GAME_SPEEDS" :key="s" class="btn small" :class="{ active: speed === s }" :aria-pressed="speed === s" @click="emit('speed', s)">{{ label(s) }}</button>
    <button class="btn small" :disabled="!canSkip" @click="emit('skip')">Skip</button>
  </div>
</template>

<style scoped>
.speeds { display: flex; gap: 4px; }
.speeds .btn.active { background: var(--accent); color: var(--panel); }
</style>
