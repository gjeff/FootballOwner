<script setup lang="ts">
import { computed } from 'vue'
import { honorsOf } from '@/engine/season/awards'
import { useGameStore } from '@/stores/game'

// Awards a player or coach has won (Jeff, Dec 29). Nothing at all for a man without any.
const props = defineProps<{ personId: string }>()
const game = useGameStore()
const honors = computed(() => honorsOf(game.game, props.personId))
</script>

<template>
  <ul v-if="honors.length" class="honors">
    <li v-for="h in honors" :key="h.title"><span class="star" aria-hidden="true">◆</span> {{ h.title }} <span class="years">{{ h.years.join(', ') }}</span></li>
  </ul>
</template>

<style scoped>
.honors { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; font-size: 12px; }
.star { color: var(--accent); }
.years { opacity: 0.75; }
</style>
