<script setup lang="ts">
import { computed } from 'vue'
import HonorsList from '@/components/players/HonorsList.vue'
import CareerTable from './CareerTable.vue'
import CoachFace from './CoachFace.vue'
import ConsensusBand from './ConsensusBand.vue'
import SpectrumBar from './SpectrumBar.vue'
import { useGameStore } from '@/stores/game'
import { careerRows, coordinatorTraits, employeeSummary, findEmployee } from '@/engine/staff/view'
import { teamColorsOf } from '@/engine/league/teamNames'
import { teamWash } from '@/utils/teamWash'
import type { StaffRole } from '@/types/people'

// Everything the owner may know about an employee or candidate (General Management & Coaching
// §7, §14): Industry Consensus bands (with the hiring-time estimate behind them once he's been
// hired), known traits, and career results when he has any. Never actual ratings or potential.

const props = defineProps<{ personId: string; /** The job he's being considered for, if any. */ forRole?: StaffRole }>()
const game = useGameStore()

const person = computed(() => findEmployee(game.game, props.personId) ?? null)
const summary = computed(() => (person.value ? employeeSummary(game.game, person.value) : null))
/** His team's colors; a man without a job is a candidate for the owner's. */
const colors = computed(() => teamColorsOf(game.game.franchises.find((f) => f.id === summary.value?.teamId) ?? game.userFranchise))
const career = computed(() => (person.value ? careerRows(game.game, person.value) : []))
const hasHire = computed(() => !!summary.value?.bands.some((b) => b.atHire))
// A coordinator works one side of the ball, so which side he leans to says nothing more (Jeff,
// Dec 14): it is already in his overall for the job. Nor does the other side's tendency: an
// offensive coordinator doesn't run the defense (Jeff, Dec 18).
const spectra = computed(() => coordinatorTraits(summary.value?.spectra ?? [], props.forRole ?? summary.value?.role ?? null))
</script>

<template>
  <div v-if="summary" class="details">
    <div class="person">
      <div class="portrait" :style="teamWash(colors)"><CoachFace :person-id="summary.id" :age="summary.age" :colors="colors" /></div>
      <div class="facts">
        <slot />
        <HonorsList :person-id="summary.id" />
      </div>
    </div>
    <div class="bands">
      <ConsensusBand v-for="b in summary.bands" :key="b.key" :row="b" show-hire />
      <p v-if="hasHire" class="note">Dashed outline: the industry's estimate when you hired him.</p>
    </div>
    <SpectrumBar v-for="x in spectra" :key="x.label" :item="x" />
    <div v-if="career.length" class="career">
      <h4>Career <span class="total">{{ summary.record }}</span></h4>
      <CareerTable :rows="career" />
    </div>
  </div>
</template>

<style scoped>
.details { display: grid; gap: 8px; }
.bands { display: grid; gap: 4px; }
.note { margin: 2px 0 0; font-size: 11px; opacity: 0.7; }
.career h4 { margin: 4px 0 2px; font-size: 11px; text-transform: uppercase; letter-spacing: 1px; color: var(--accent); display: flex; justify-content: space-between; }
.total { color: var(--ink); opacity: 0.8; }
.career { max-height: 168px; overflow-y: auto; }
.person { display: flex; align-items: center; gap: 12px; }
.portrait { flex: none; width: 64px; padding: 2px 4px 0; background: radial-gradient(ellipse 120% 110% at 0% 0%, var(--wash-a), var(--wash-b) 40%, var(--wash-c) 75%, transparent); }
.facts { flex: 1; min-width: 0; display: grid; gap: 4px; font-size: 12px; }
</style>
