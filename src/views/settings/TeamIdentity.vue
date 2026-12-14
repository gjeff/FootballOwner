<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useGameStore } from '@/stores/game'
import ColorField from '@/components/ui/ColorField.vue'
import { cleanAbbreviation, isValidAbbreviation, teamColorsOf } from '@/engine/league/teamNames'
import type { TeamColors } from '@/types/game'

// Mascot, abbreviation and colors, changeable at any time (Jeff, Dec 14): to fix a mistake, or
// colors that turn out hard to see. Cosmetic only; nothing else in the game depends on them.

const game = useGameStore()
const team = computed(() => game.userFranchise)
const mascot = ref('')
const abbreviation = ref('')
const colors = ref<TeamColors>({ primary: '#000000', accent: '#ffffff' })

function load() {
  const f = team.value
  if (!f) return
  mascot.value = f.mascot
  abbreviation.value = f.abbreviation
  colors.value = { ...teamColorsOf(f) }
}
watch(team, load, { immediate: true })

const taken = computed(() => (game.state?.franchises ?? []).filter((f) => f.id !== team.value?.id).map((f) => f.abbreviation))
const codeTaken = computed(() => taken.value.includes(abbreviation.value))
const changed = computed(() => {
  const f = team.value
  if (!f) return false
  const c = teamColorsOf(f)
  return mascot.value.trim() !== f.mascot || abbreviation.value !== f.abbreviation || colors.value.primary !== c.primary || colors.value.accent !== c.accent
})
const valid = computed(() => mascot.value.trim().length > 0 && isValidAbbreviation(abbreviation.value) && !codeTaken.value)
const onAbbreviation = (e: Event) => (abbreviation.value = cleanAbbreviation((e.target as HTMLInputElement).value))
const save = () => game.setIdentity({ mascot: mascot.value, abbreviation: abbreviation.value, colors: { ...colors.value } })
</script>

<template>
  <div v-if="team" class="identity">
    <p class="blurb">The {{ team.name }} {{ team.mascot }}. Change the mascot, abbreviation or colors at any time.</p>
    <label class="field">Mascot
      <input v-model="mascot" class="text-input" type="text" maxlength="30" />
    </label>
    <label class="field">Abbreviation
      <input :value="abbreviation" class="text-input abbr" type="text" maxlength="3" autocapitalize="characters" @input="onAbbreviation" />
    </label>
    <p v-if="codeTaken" class="bad">Another club already uses {{ abbreviation }}.</p>
    <div class="colors">
      <ColorField v-model="colors.primary" label="Main" />
      <ColorField v-model="colors.accent" label="Accent" />
      <span class="preview" :style="{ background: colors.primary, color: colors.accent, borderColor: colors.accent }">{{ abbreviation || 'ABC' }}</span>
    </div>
    <div class="row">
      <button class="btn" :disabled="!changed" @click="load">Undo</button>
      <button class="btn primary" :disabled="!changed || !valid" @click="save">Save</button>
    </div>
  </div>
</template>

<style scoped>
.identity { display: grid; gap: 10px; }
.blurb { margin: 0; font-size: 12px; opacity: 0.85; }
.field { display: grid; gap: 4px; font-size: 12px; }
.abbr { max-width: 6em; text-transform: uppercase; }
.bad { margin: 0; font-size: 12px; color: var(--bad); }
.colors { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.preview { display: inline-grid; place-items: center; min-width: 44px; height: 28px; padding: 0 6px; border: 2px solid; font-weight: bold; letter-spacing: 1px; }
.row { display: flex; gap: 8px; justify-content: flex-end; }
</style>
