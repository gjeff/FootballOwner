<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useNewGameStore } from '@/stores/newGame'
import { useGameStore } from '@/stores/game'
import { getCity } from '@/data/cities'
import type { EventSource, PersonnelInvolvement } from '@/types/game'

const router = useRouter()
const draft = useNewGameStore()
const game = useGameStore()
const creating = ref(false)
const error = ref('')

const city = computed(() => (draft.cityId ? getCity(draft.cityId) : null))
const yesNo = (b: boolean) => (b ? 'Yes' : 'No')
const EVENT_LABELS: Record<EventSource, string> = { real: 'Real-world', 'made-up': 'Made-up', none: 'None' }
const cap = (s: PersonnelInvolvement) => s.charAt(0).toUpperCase() + s.slice(1)

async function onCreate() {
  const config = draft.toConfig()
  if (!config || creating.value) return
  creating.value = true
  error.value = ''
  try {
    await game.newGame(config)
    draft.reset()
    router.push({ name: 'game' })
  } catch (e) {
    console.error(e)
    error.value = 'Could not save the new game. Please try again.'
    creating.value = false
  }
}
</script>

<template>
  <main class="screen">
    <h2>Ready to start?</h2>

    <section class="panel">
      <h2>Your franchise</h2>
      <ul class="details">
        <li><span>Team</span><span>{{ draft.teamLocationName }} {{ draft.mascotName }} ({{ draft.abbreviation }})</span></li>
        <li><span>City</span><span>{{ city?.name }}, {{ city?.state }}</span></li>
        <li><span>Starting year</span><span>{{ draft.startYear }}</span></li>
      </ul>
    </section>

    <section class="panel">
      <h2>Options</h2>
      <ul class="details">
        <li><span>League</span><span>{{ draft.leagueName }}</span></li>
        <li><span>Teams</span><span>{{ draft.teamCount }}</span></li>
        <li><span>Difficulty</span><span class="cap">{{ draft.options.difficulty }}</span></li>
        <li><span>Complexity</span><span class="cap">{{ draft.options.complexity }}</span></li>
        <li><span>Initial capital</span><span>${{ draft.options.finances.initialCapital.toLocaleString() }}</span></li>
        <li><span>Teams can fold</span><span>{{ yesNo(draft.options.allowTeamsToFold) }}</span></li>
        <li><span>Player strikes</span><span>{{ yesNo(draft.options.allowLaborStoppages) }}</span></li>
        <li><span>Events</span><span>{{ EVENT_LABELS[draft.options.events] }}</span></li>
        <li><span>Free agency involvement</span><span>{{ cap(draft.options.personnelInvolvement.freeAgency) }}</span></li>
        <li><span>Draft involvement</span><span>{{ cap(draft.options.personnelInvolvement.draft) }}</span></li>
      </ul>
    </section>

    <p v-if="error" class="error">{{ error }}</p>

    <div class="row">
      <button class="btn" :disabled="creating" @click="router.push({ name: 'new-game-options' })">Back</button>
      <button class="btn primary" :disabled="creating" @click="onCreate">
        {{ creating ? 'Creating…' : 'Create League' }}
      </button>
    </div>
  </main>
</template>

<style scoped>
.cap { text-transform: capitalize; }
.error { margin: 0; color: #ef4444; }
.row { display: flex; justify-content: space-between; gap: 12px; }
</style>
