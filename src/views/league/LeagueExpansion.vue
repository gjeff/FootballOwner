<script setup lang="ts">
// PLACEHOLDER: the Expansion screen, opened from League Finances. Mechanics come with the
// Expansion design (new franchises, fees and incentives, replacement teams).
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import MainScreen from '@/components/layout/MainScreen.vue'
import { useGameStore } from '@/stores/game'
import { PHASE_TITLES } from '@/types/game'
import { formatDate } from '@/utils/format'

const router = useRouter()
const clock = computed(() => useGameStore().game.clock)
</script>

<template>
  <MainScreen :title="PHASE_TITLES[clock.phase]" :subtitle="formatDate(clock.date)" show-nav nav-title="League Expansion">
    <section class="panel">
      <p>Expansion isn't built yet. New franchises, expansion fees and incentives will be managed here.</p>
    </section>
    <button class="btn" @click="router.push({ name: 'league-finances' })">Back to League Finances</button>
  </MainScreen>
</template>
