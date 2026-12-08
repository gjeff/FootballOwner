<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useNewGameStore } from '@/stores/newGame'
import ToggleRow from '@/components/ui/ToggleRow.vue'
import RadioGroup from '@/components/ui/RadioGroup.vue'
import { INVOLVEMENT_LIMITS } from '@/engine/league/difficulty'
import type { EventSource, PersonnelInvolvement } from '@/types/game'

const router = useRouter()
const draft = useNewGameStore()
const showAdvanced = ref(false)

const PRESETS = ['easy', 'normal', 'hard'] as const

const eventChoices: { value: EventSource; label: string; hint: string }[] = [
  { value: 'real', label: 'Real-world Events', hint: 'World Wars, the Depression, Vietnam, and so on' },
  { value: 'made-up', label: 'Made-up Events', hint: 'Fictional wars, depressions, and other shocks' },
  { value: 'none', label: 'No Major Events', hint: 'Just normal economics, no shocks' },
]

const INVOLVEMENT_LABELS: Record<PersonnelInvolvement, string> = {
  delegated: 'Delegated',
  light: 'Light',
  standard: 'Standard',
  detailed: 'Detailed',
  extensive: 'Extensive',
}
const involvementChoices = (Object.keys(INVOLVEMENT_LABELS) as PersonnelInvolvement[]).map((value) => ({
  value,
  label: INVOLVEMENT_LABELS[value],
  hint: INVOLVEMENT_LIMITS[value] === 0 ? 'Your GM makes every call' : `Up to ${INVOLVEMENT_LIMITS[value]} decisions`,
}))
</script>

<template>
  <main class="screen">
    <h2>Game options</h2>

    <section class="panel">
      <h2>Difficulty<span v-if="draft.difficulty === 'custom'"> · Custom</span></h2>
      <div class="presets">
        <button
          v-for="p in PRESETS"
          :key="p"
          class="btn preset"
          :class="{ primary: draft.difficulty === p }"
          @click="draft.setDifficulty(p)"
        >
          {{ p }}
        </button>
      </div>
      <p v-if="draft.difficulty === 'custom'" class="note">Choosing a preset resets your changes.</p>
      <ul class="details">
        <li><span>Complexity</span><span class="cap">{{ draft.options.complexity }}</span></li>
        <li><span>Injury frequency</span><span>×{{ draft.options.injuryFrequency.toFixed(1) }}</span></li>
        <li><span>Scouting accuracy</span><span>×{{ draft.options.scoutingAccuracy.toFixed(1) }}</span></li>
      </ul>
    </section>

    <button class="btn" @click="showAdvanced = !showAdvanced">Advanced options {{ showAdvanced ? '▴' : '▾' }}</button>

    <template v-if="showAdvanced">
      <section class="panel">
        <h2>League</h2>
        <ToggleRow
          label="Other teams can fold"
          :model-value="draft.options.allowTeamsToFold"
          @update:model-value="draft.setOption('allowTeamsToFold', $event)"
        />
        <ToggleRow
          label="Player strikes"
          :model-value="draft.options.allowLaborStoppages"
          @update:model-value="draft.setOption('allowLaborStoppages', $event)"
        />
      </section>

      <section class="panel">
        <h2>Events</h2>
        <RadioGroup
          name="events"
          :model-value="draft.options.events"
          :options="eventChoices"
          @update:model-value="draft.setOption('events', $event)"
        />
      </section>

      <section class="panel">
        <h2>Free agency involvement</h2>
        <p class="note">How many significant signings and releases your GM brings to you each year.</p>
        <RadioGroup
          name="involvement-fa"
          :model-value="draft.options.personnelInvolvement.freeAgency"
          :options="involvementChoices"
          @update:model-value="draft.setInvolvement('freeAgency', $event)"
        />
      </section>

      <section class="panel">
        <h2>Draft involvement</h2>
        <p class="note">How many of your draft picks your GM brings to you.</p>
        <RadioGroup
          name="involvement-draft"
          :model-value="draft.options.personnelInvolvement.draft"
          :options="involvementChoices"
          @update:model-value="draft.setInvolvement('draft', $event)"
        />
      </section>
    </template>

    <div class="row">
      <button class="btn" @click="router.push({ name: 'new-game-city' })">Back</button>
      <button class="btn primary" @click="router.push({ name: 'new-game-review' })">Next</button>
    </div>
  </main>
</template>

<style scoped>
.presets { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 12px; }
.preset { text-transform: capitalize; padding: 8px; }
.cap { text-transform: capitalize; }
.note { margin: 0 0 12px; opacity: 0.8; font-size: 12px; }
.row { display: flex; justify-content: space-between; gap: 12px; }
</style>
