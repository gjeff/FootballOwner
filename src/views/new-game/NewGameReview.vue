<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useNewGameStore } from '@/stores/newGame'
import { useGameStore } from '@/stores/game'
import { getCity } from '@/data/cities'
import { claimFranchise } from '@/engine/league/existingLeague'
import type { EventSource, PersonnelInvolvement } from '@/types/game'

const router = useRouter()
const draft = useNewGameStore()
const game = useGameStore()
const creating = ref(false)
const error = ref('')

const city = computed(() => (draft.cityId ? getCity(draft.cityId) : null))
const stadiumLine = computed(() => {
  if (draft.existing) return draft.teamId ? (draft.prepared?.state.finances[draft.teamId]?.stadium.name ?? '') : ''
  return draft.venueOptions.find((o) => o.id === draft.stadiumOption)?.label ?? ''
})
const yesNo = (b: boolean) => (b ? 'Yes' : 'No')
const EVENT_LABELS: Record<EventSource, string> = { real: 'Real-world', 'made-up': 'Made-up', none: 'None' }
const cap = (s: PersonnelInvolvement) => s.charAt(0).toUpperCase() + s.slice(1)

async function onCreate() {
  const config = draft.toConfig()
  if (!config || creating.value) return
  creating.value = true
  error.value = ''
  try {
    // An existing league: the prepared one, with his club claimed. Otherwise a new league built
    // from the same seed he has been shown (his venue choice is in the options).
    if (draft.existing && draft.prepared && draft.teamId) {
      await game.startClaimed(
        claimFranchise(draft.prepared.state, draft.teamId, { name: draft.teamLocationName, mascot: draft.mascotName, abbreviation: draft.abbreviation, colors: { ...draft.colors } }),
      )
    } else await game.newGame(config, draft.seed)
    draft.reset()
    // First his Team Settings, then the hiring (Jeff, Dec 15).
    router.push({ name: 'team-settings' })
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
        <li>
          <span>Colors</span>
          <span class="swatches"><i :style="{ background: draft.colors.primary }" /><i :style="{ background: draft.colors.accent }" /></span>
        </li>
        <li><span>City</span><span>{{ city?.name }}, {{ city?.state }}</span></li>
        <li><span>League</span><span>{{ draft.existing ? 'Continuing an existing league' : 'A new league' }}</span></li>
        <li v-if="draft.standardCities"><span>City populations</span><span>Standardized</span></li>
        <li><span>Stadium</span><span>{{ stadiumLine }}</span></li>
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
        <li><span>Draft involvement</span><span>{{ draft.options.personnelInvolvement.draft === 'delegated' ? 'Delegated' : 'Make my own picks' }}</span></li>
      </ul>
    </section>

    <p v-if="error" class="error">{{ error }}</p>

    <div class="row">
      <button class="btn" :disabled="creating" @click="router.push({ name: 'new-game-stadium' })">Back</button>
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
.swatches { display: inline-flex; gap: 4px; }
.swatches i { width: 16px; height: 16px; border: 1px solid var(--panel-light); display: inline-block; }
</style>
