<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useGameStore } from '@/stores/game'
import ColorField from '@/components/ui/ColorField.vue'
import { TEAM_NAME_LENGTH } from '@/data/teamNames'
import { cleanAbbreviation, isValidAbbreviation, teamColorsOf } from '@/engine/league/teamNames'
import type { Franchise, TeamColors } from '@/types/game'

// A club's mascot, abbreviation and colors, and for the other clubs its location name (Jeff, Dec
// 14 and 28). Cosmetic only; nothing else in the game depends on them.

const props = defineProps<{ team: Franchise; withName?: boolean }>()
const emit = defineEmits<{ saved: [] }>()
const game = useGameStore()
const name = ref('')
const mascot = ref('')
const abbreviation = ref('')
const colors = ref<TeamColors>({ primary: '#000000', accent: '#ffffff' })

function load() {
  const f = props.team
  name.value = f.name
  mascot.value = f.mascot
  abbreviation.value = f.abbreviation
  colors.value = { ...teamColorsOf(f) }
}
// Another club, or this one just saved; not every change of the game around it.
watch(() => { const f = props.team; return [f.id, f.name, f.mascot, f.abbreviation, f.colors?.primary, f.colors?.accent].join('|') }, load, { immediate: true })

const taken = computed(() => (game.state?.franchises ?? []).filter((f) => f.id !== props.team.id).map((f) => f.abbreviation))
const codeTaken = computed(() => taken.value.includes(abbreviation.value))
const changed = computed(() => {
  const f = props.team
  const c = teamColorsOf(f)
  return name.value.trim() !== f.name || mascot.value.trim() !== f.mascot || abbreviation.value !== f.abbreviation || colors.value.primary !== c.primary || colors.value.accent !== c.accent
})
const valid = computed(() => name.value.trim().length > 0 && mascot.value.trim().length > 0 && isValidAbbreviation(abbreviation.value) && !codeTaken.value)
const onAbbreviation = (e: Event) => (abbreviation.value = cleanAbbreviation((e.target as HTMLInputElement).value))
async function save() {
  await game.setIdentity({ name: name.value, mascot: mascot.value, abbreviation: abbreviation.value, colors: { ...colors.value } }, props.team.id)
  emit('saved')
}
</script>

<template>
  <div class="identity">
    <label v-if="withName" class="field">Location name
      <input v-model="name" class="text-input" type="text" :maxlength="TEAM_NAME_LENGTH" />
    </label>
    <label class="field">Mascot
      <input v-model="mascot" class="text-input" type="text" :maxlength="TEAM_NAME_LENGTH" />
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
.field { display: grid; gap: 4px; font-size: 12px; }
.abbr { max-width: 6em; text-transform: uppercase; }
.bad { margin: 0; font-size: 12px; color: var(--bad); }
.colors { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.preview { display: inline-grid; place-items: center; min-width: 44px; height: 28px; padding: 0 6px; border: 2px solid; font-weight: bold; letter-spacing: 1px; }
.row { display: flex; gap: 8px; justify-content: flex-end; }
</style>
