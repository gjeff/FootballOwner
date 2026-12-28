<script setup lang="ts">
import { computed } from 'vue'
import { useGameStore } from '@/stores/game'
import TeamIdentityForm from '@/components/teams/TeamIdentityForm.vue'

// The owner's own mascot, abbreviation and colors, changeable at any time (Jeff, Dec 14): to fix a
// mistake, or colors that turn out hard to see.

const game = useGameStore()
const team = computed(() => game.userFranchise)
</script>

<template>
  <div v-if="team" class="identity">
    <p class="blurb">The {{ team.name }} {{ team.mascot }}. Change the mascot, abbreviation or colors at any time.</p>
    <TeamIdentityForm :team="team" />
  </div>
</template>

<style scoped>
.identity { display: grid; gap: 10px; }
.blurb { margin: 0; font-size: 12px; opacity: 0.85; }
</style>
