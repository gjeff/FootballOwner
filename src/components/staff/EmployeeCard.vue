<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import FormerPersonCard from '@/components/players/FormerPersonCard.vue'
import HonorsList from '@/components/players/HonorsList.vue'
import { formerPerson } from '@/engine/players/card'
import CareerTable from './CareerTable.vue'
import CoachFace from './CoachFace.vue'
import ConsensusBand from './ConsensusBand.vue'
import SpectrumBar from './SpectrumBar.vue'
import { useGameStore } from '@/stores/game'
import { useEmployeeCardStore } from '@/stores/employeeCard'
import { careerRows, coordinatorTraits, employeeSummary, findEmployee } from '@/engine/staff/view'
import { teamColorsOf } from '@/engine/league/teamNames'
import { teamWash } from '@/utils/teamWash'
import { formatSalary } from '@/utils/format'

// The Employee Card (General Management & Coaching §7): who he is, his salary and tenure, the
// industry's current and hiring-time estimate of each ability with its uncertainty, his known
// specialty and tendencies, and his career results. Never his actual ratings or potential.

const game = useGameStore()
const card = useEmployeeCardStore()

type Tab = 'summary' | 'career'
const tab = ref<Tab>('summary')
watch(() => card.personId, () => (tab.value = 'summary'))

const person = computed(() => (game.state && card.personId ? (findEmployee(game.state, card.personId) ?? null) : null))
const former = computed(() => (game.state && card.personId && !person.value ? formerPerson(game.state, card.personId) : null))
const summary = computed(() => (game.state && person.value ? employeeSummary(game.state, person.value) : null))
const colors = computed(() => (game.state && summary.value ? teamColorsOf(game.game.franchises.find((f) => f.id === summary.value!.teamId) ?? game.userFranchise) : null))
// A coordinator's side-of-the-ball lean says nothing new about him (Jeff, Dec 14), nor does the other side's tendency (Dec 18).
const traits = computed(() => coordinatorTraits(summary.value?.spectra ?? [], summary.value?.role ?? null))
const career = computed(() => (game.state && person.value ? careerRows(game.state, person.value) : []))
const hasHire = computed(() => !!summary.value?.bands.some((b) => b.atHire))

const onKey = (e: KeyboardEvent) => {
  if (e.key === 'Escape' && card.personId) card.close()
}
onMounted(() => window.addEventListener('keydown', onKey))
onUnmounted(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <Teleport to="body">
    <div v-if="summary" class="overlay" @click.self="card.close()">
      <div class="card" role="dialog" aria-modal="true" :aria-label="summary.name">
        <header class="top">
          <div class="identity">
          <div v-if="colors" class="portrait" :style="teamWash(colors)"><CoachFace :person-id="summary.id" :age="summary.age" :colors="colors" /></div>
          <div class="about">
          <div class="title">
            <h2>{{ summary.name }}</h2>
            <button class="close" aria-label="Close" @click="card.close()">✕</button>
          </div>
          <p class="team">{{ summary.status }}</p>
          <dl class="vitals">
            <div><dt>Age</dt><dd>{{ summary.age }}</dd></div>
            <div v-if="summary.salary !== null"><dt>Salary</dt><dd>{{ formatSalary(summary.salary) }}</dd></div>
            <div v-if="summary.role"><dt>Tenure</dt><dd>{{ summary.tenure }} yr</dd></div>
            <div><dt>Seasons</dt><dd>{{ summary.seasons }}</dd></div>
            <div v-if="summary.record"><dt>Record</dt><dd>{{ summary.record }}</dd></div>
          </dl>
          <HonorsList :person-id="summary.id" />
          </div>
          </div>
          <nav class="tabs" role="tablist">
            <button role="tab" :aria-selected="tab === 'summary'" :class="{ active: tab === 'summary' }" @click="tab = 'summary'">Summary</button>
            <button role="tab" :aria-selected="tab === 'career'" :class="{ active: tab === 'career' }" @click="tab = 'career'">Career</button>
          </nav>
        </header>

        <div class="body">
          <template v-if="tab === 'summary'">
            <section>
              <h3>Industry Consensus</h3>
              <ConsensusBand v-for="b in summary.bands" :key="b.key" :row="b" show-hire />
              <p class="note small">Bands are the industry's estimate; wider means less is known.<template v-if="hasHire"> The dashed outline is the estimate when you hired him.</template></p>
            </section>
            <section v-if="traits.length">
              <h3>Known traits</h3>
              <SpectrumBar v-for="x in traits" :key="x.label" :item="x" />
            </section>
          </template>
          <section v-else>
            <h3>Career</h3>
            <p v-if="!career.length" class="note">No seasons in a named job in this league yet.</p>
            <CareerTable v-else :rows="career" />
          </section>
        </div>
      </div>
    </div>
    <div v-else-if="former" class="overlay" @click.self="card.close()">
      <FormerPersonCard :person="former" @close="card.close()" />
    </div>
  </Teleport>
</template>

<style scoped>
.overlay { position: fixed; inset: 0; background: rgba(0, 0, 0, 0.6); display: flex; align-items: center; justify-content: center; z-index: 50; padding: 8px; }
.card {
  background: var(--panel); color: var(--ink); border: 2px solid var(--panel-light); box-shadow: 4px 4px 0 var(--shadow);
  width: min(560px, 100%); max-height: min(92vh, 100%); display: flex; flex-direction: column; min-height: 0;
}
.top { padding: 10px 12px 0; border-bottom: 2px solid var(--panel-light); flex: none; }
.title { display: flex; align-items: center; gap: 8px; }
.title h2 { margin: 0; font-size: 18px; flex: 1; }
.close { border: 0; background: none; color: var(--ink); font: inherit; font-size: 16px; cursor: pointer; min-width: 32px; min-height: 32px; }
.team { margin: 2px 0 6px; font-size: 13px; opacity: 0.85; }
.vitals { display: flex; flex-wrap: wrap; gap: 6px 16px; margin: 0 0 8px; }
.vitals div { display: grid; }
.vitals dt { font-size: 10px; text-transform: uppercase; opacity: 0.6; }
.vitals dd { margin: 0; font-size: 14px; }
.tabs { display: flex; gap: 4px; }
.tabs button { border: 0; border-bottom: 3px solid transparent; background: none; color: var(--ink); font: inherit; font-size: 13px; padding: 6px 10px; cursor: pointer; opacity: 0.75; }
.tabs button.active { border-bottom-color: var(--accent); color: var(--accent); opacity: 1; }
.body { overflow-y: auto; padding: 10px 12px 14px; display: grid; gap: 14px; min-height: 0; }
section { display: grid; gap: 8px; }
h3 { margin: 0; font-size: 12px; text-transform: uppercase; letter-spacing: 1px; color: var(--accent); }
.note { margin: 0; font-size: 12px; opacity: 0.8; }
.note.small { font-size: 11px; }
/* Who he is beside his face. */
.identity { display: flex; gap: 12px; align-items: flex-start; }
.portrait { flex: none; width: 76px; padding: 2px 4px 0; background: radial-gradient(ellipse 120% 110% at 0% 0%, var(--wash-a), var(--wash-b) 40%, var(--wash-c) 75%, transparent); }
.about { flex: 1; min-width: 0; padding-bottom: 6px; }
</style>
