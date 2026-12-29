<script setup lang="ts">
import { computed } from 'vue'
import HonorsList from '@/components/players/HonorsList.vue'
import ConsensusBand from './ConsensusBand.vue'
import SpectrumBar from './SpectrumBar.vue'
import { useGameStore } from '@/stores/game'
import { careerRows, coordinatorTraits, employeeSummary, findEmployee } from '@/engine/staff/view'
import type { StaffRole } from '@/types/people'

// Everything the owner may know about an employee or candidate (General Management & Coaching
// §7, §14): Industry Consensus bands (with the hiring-time estimate behind them once he's been
// hired), known traits, and career results when he has any. Never actual ratings or potential.

const props = defineProps<{ personId: string; /** The job he's being considered for, if any. */ forRole?: StaffRole }>()
const game = useGameStore()

const person = computed(() => findEmployee(game.game, props.personId) ?? null)
const summary = computed(() => (person.value ? employeeSummary(game.game, person.value) : null))
const career = computed(() => (person.value ? careerRows(game.game, person.value) : []))
const hasHire = computed(() => !!summary.value?.bands.some((b) => b.atHire))
// A coordinator works one side of the ball, so which side he leans to says nothing more (Jeff,
// Dec 14): it is already in his overall for the job. Nor does the other side's tendency: an
// offensive coordinator doesn't run the defense (Jeff, Dec 18).
const spectra = computed(() => coordinatorTraits(summary.value?.spectra ?? [], props.forRole ?? summary.value?.role ?? null))
</script>

<template>
  <div v-if="summary" class="details">
    <HonorsList :person-id="summary.id" />
    <div class="bands">
      <ConsensusBand v-for="b in summary.bands" :key="b.key" :row="b" show-hire />
      <p v-if="hasHire" class="note">Dashed outline: the industry's estimate when you hired him.</p>
    </div>
    <SpectrumBar v-for="x in spectra" :key="x.label" :item="x" />
    <div v-if="career.length" class="career">
      <h4>Career <span class="total">{{ summary.record }}</span></h4>
      <table>
        <tbody>
          <tr v-for="r in career" :key="r.key">
            <td>{{ r.year }}</td><td class="team">{{ r.team }}</td><td>{{ r.role }}</td><td class="num">{{ r.record }}<span v-if="r.champion" class="champ"> ★</span></td>
          </tr>
        </tbody>
      </table>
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
table { border-collapse: collapse; width: 100%; font-size: 12px; font-variant-numeric: tabular-nums; }
td { padding: 2px 4px; border-bottom: 1px solid var(--panel-light); white-space: nowrap; }
td.team { white-space: normal; }
td.num { text-align: right; }
.champ { color: var(--accent); }
</style>
