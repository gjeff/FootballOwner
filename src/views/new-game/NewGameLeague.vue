<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useNewGameStore } from '@/stores/newGame'
import { maxTeams } from '@/data/eras'

const router = useRouter()
const draft = useNewGameStore()

const max = computed(() => maxTeams(draft.era))
const canContinue = computed(() => draft.leagueName.trim().length > 0)
</script>

<template>
  <main class="screen">
    <h2>Your league</h2>

    <section class="panel">
      <h2>League name</h2>
      <input v-model="draft.leagueName" class="text-input" type="text" maxlength="40" placeholder="League name" />
    </section>

    <section class="panel">
      <h2>Number of teams</h2>
      <div class="stepper">
        <button class="btn" :disabled="draft.teamCount <= draft.era.teams.min" @click="draft.setTeamCount(draft.teamCount - 1)">−</button>
        <span class="count">{{ draft.teamCount }}</span>
        <button class="btn" :disabled="draft.teamCount >= max" @click="draft.setTeamCount(draft.teamCount + 1)">+</button>
      </div>
      <p class="note">
        Suggested for {{ draft.startYear }}: {{ draft.era.teams.default }}
        (range {{ draft.era.teams.min }}–{{ max }})
      </p>
    </section>

    <div class="row">
      <button class="btn" @click="router.push({ name: 'new-game-year' })">Back</button>
      <button class="btn primary" :disabled="!canContinue" @click="router.push({ name: 'new-game-city' })">Next</button>
    </div>
  </main>
</template>

<style scoped>
.stepper { display: flex; align-items: center; justify-content: center; gap: 24px; }
.stepper .btn { width: 56px; }
.count { min-width: 2ch; text-align: center; font-size: 24px; color: var(--accent); }
.note { margin: 12px 0 0; opacity: 0.8; font-size: 12px; text-align: center; }
</style>
