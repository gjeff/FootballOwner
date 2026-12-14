<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useNewGameStore } from '@/stores/newGame'
import { TEAM_COLORS } from '@/data/teamNames'
import { cleanAbbreviation, isValidAbbreviation } from '@/engine/league/teamNames'

// Continue an Existing League: the club he picked, renamed if he likes (Jeff, Dec 14). Its own
// name, mascot, code and colors fill in.

const router = useRouter()
const draft = useNewGameStore()

const team = computed(() => draft.prepared?.state.franchises.find((f) => f.id === draft.teamId) ?? null)
const takenCodes = computed(() => (draft.prepared?.state.franchises ?? []).filter((f) => f.id !== draft.teamId).map((f) => f.abbreviation))
const codeTaken = computed(() => takenCodes.value.includes(draft.abbreviation))
const canContinue = computed(() => draft.teamLocationName.trim().length > 0 && isValidAbbreviation(draft.abbreviation) && !codeTaken.value)
const onAbbreviation = (e: Event) => (draft.abbreviation = cleanAbbreviation((e.target as HTMLInputElement).value))
const shuffleColors = () => {
  const others = TEAM_COLORS.filter((c) => c.primary !== draft.colors.primary)
  draft.colors = { ...others[Math.floor(Math.random() * others.length)]! }
}
</script>

<template>
  <main class="screen">
    <h2>Your club</h2>
    <section v-if="team" class="panel">
      <p class="note">You're taking over the {{ team.name }} {{ team.mascot }}. Keep the name or make it your own.</p>
      <h2>Location Name</h2>
      <input v-model="draft.teamLocationName" class="text-input" type="text" maxlength="30" placeholder="Team name" />
      <h2 class="field-heading">Mascot</h2>
      <input v-model="draft.mascotName" class="text-input" type="text" maxlength="30" placeholder="Mascot" />
      <h2 class="field-heading">Team Colors</h2>
      <div class="colors">
        <label class="swatch-field"><input v-model="draft.colors.primary" type="color" aria-label="Main color" /><span>Main</span></label>
        <label class="swatch-field"><input v-model="draft.colors.accent" type="color" aria-label="Accent color" /><span>Accent</span></label>
        <span class="preview" :style="{ background: draft.colors.primary, color: draft.colors.accent, borderColor: draft.colors.accent }">{{ draft.abbreviation || 'ABC' }}</span>
        <button type="button" class="btn small" @click="shuffleColors">Shuffle</button>
      </div>
      <h2 class="field-heading">Abbreviation</h2>
      <input :value="draft.abbreviation" class="text-input abbr" type="text" maxlength="3" placeholder="CLE" autocapitalize="characters" @input="onAbbreviation" />
      <p v-if="codeTaken" class="note bad">Another club already uses {{ draft.abbreviation }}.</p>
    </section>

    <div class="row">
      <button class="btn" @click="router.push({ name: 'new-game-teams' })">Back</button>
      <button class="btn primary" :disabled="!canContinue" @click="router.push({ name: 'new-game-stadium' })">Next</button>
    </div>
  </main>
</template>

<style scoped>
.note { margin: 0 0 8px; font-size: 12px; opacity: 0.85; line-height: 1.4; }
.note.bad { color: var(--bad); opacity: 1; margin-top: 6px; }
.field-heading { margin-top: 12px; }
.abbr { max-width: 6em; text-transform: uppercase; }
.colors { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.swatch-field { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; }
.swatch-field input[type='color'] { width: 36px; height: 28px; padding: 0; border: 1px solid var(--panel-light); background: none; cursor: pointer; }
.preview { display: inline-grid; place-items: center; min-width: 44px; height: 28px; padding: 0 6px; border: 2px solid; font-weight: bold; letter-spacing: 1px; }
</style>
