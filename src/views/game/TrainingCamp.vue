<script setup lang="ts">
import { computed, nextTick, watch } from 'vue'
import { useRouter } from 'vue-router'
import MainScreen from '@/components/layout/MainScreen.vue'
import SettingSlider from '@/components/ui/SettingSlider.vue'
import PlayerFace from '@/components/players/PlayerFace.vue'
import { teamColorsOf, teamFullName } from '@/engine/league/teamNames'
import { isOnePlatoon } from '@/engine/league/positions'
import { campGroupSizes, leagueDifficulty, ownerCampDefaults, ownerCampPlan } from '@/engine/season/trainingCamp'
import { useAttentionStore } from '@/stores/attention'
import { useGameStore } from '@/stores/game'
import { usePlayerCardStore } from '@/stores/playerCard'
import { teamWash } from '@/utils/teamWash'
import { formatDate } from '@/utils/format'
import type { CampFocus, CampNote } from '@/types/camp'
import { useAdvance } from './advanceFlow'

// Training Camp (Jeff, Dec 30): one screen to say what camp is for, then, once it has been held,
// the Training Camp Review. The dotted line on each slider is where Team Settings would put it (on
// Difficulty, the league's average); moving a slider changes this camp only.

const router = useRouter()
const store = useGameStore()
const card = usePlayerCardStore()
const attention = useAttentionStore()
const g = computed(() => store.game)
const setup = computed(() => g.value.clock.phase === 'TrainingCamp')
const report = computed(() => (setup.value ? null : (g.value.trainingCamp?.report ?? null)))

// ---- Before ----

const plan = computed(() => ownerCampPlan(g.value))
const defaults = computed(() => ownerCampDefaults(g.value))
const special = computed(() => store.userTeamSettings?.allocation.specialTeams ?? 0)
const changed = computed(() => Object.keys(g.value.trainingCamp?.owner ?? {}).length > 0)
const sizes = computed(() => (setup.value ? campGroupSizes(g.value) : { starters: 0, backups: 0, young: 0 }))
const bothWays = computed(() => isOnePlatoon(g.value))
const FOCUS: { key: CampFocus; label: string; text: string }[] = [
  { key: 'starters', label: 'Starters', text: 'Sharpens the men who will play now. Veterans gain a little for this season only.' },
  { key: 'backups', label: 'Backups', text: 'Gets the next man ready.' },
  { key: 'young', label: 'Young Players', text: 'Players in their first three seasons. They improve the most, and keep it.' },
]
const TEAM_LINE = 'From your Team Settings'

const advance = useAdvance()
async function start() {
  if (!(await advance({ kind: 'endOfPhase' }))) void router.push({ name: 'game' })
}

// ---- After ----

watch(setup, () => nextTick(() => window.scrollTo({ top: 0 })))

const teams = computed(() => new Map(g.value.franchises.map((f) => [f.id, f])))
const colorsOf = (id: string) => {
  const f = teams.value.get(id)
  return f ? teamColorsOf(f) : { primary: '#6b7280', accent: '#d1d5db' }
}
const looks = computed(() => new Map(g.value.players.map((p) => [p.id, p.look])))
const groups = computed(() =>
  report.value
    ? [
        { title: teamFullName(store.userFranchise), notes: report.value.own, none: 'A quiet camp: nobody stood out, and nobody got badly hurt.' },
        { title: 'Around the League', notes: report.value.league, none: 'Nothing much to report from the other camps.' },
      ]
    : [],
)
const openCard = (n: CampNote) => card.open(n.playerId, [...new Set(groups.value.flatMap((x) => x.notes.map((y) => y.playerId)))])
const hardness = computed(() => {
  const d = (report.value?.plan.difficulty ?? 50) - (report.value?.leagueDifficulty ?? 50)
  return Math.abs(d) <= 5 ? 'about as hard as most' : d > 25 ? 'far harder than most' : d > 0 ? 'harder than most' : d < -25 ? 'far easier than most' : 'easier than most'
})
const hurtLine = computed(() => {
  const r = report.value
  if (!r) return ''
  const some = r.hurt === 0 ? 'None of your players missed time' : r.hurt === 1 ? '1 of your players was hurt' : `${r.hurt} of your players were hurt`
  const games = r.hurt === 0 ? '' : r.missing === 0 ? ', and all should be back for the opener' : r.missing === r.hurt ? ', and will miss games' : `, and ${r.missing} will miss games`
  return `${some}${games}. The other clubs averaged ${r.leagueHurt}.`
})
function done() {
  if (store.lastOutcome?.stop.reason === 'decision' && g.value.decisions.length) attention.request('New things need your attention.')
  void router.push({ name: 'game' })
}
</script>

<template>
  <MainScreen :title="setup ? 'Training Camp' : 'Training Camp Review'" :subtitle="setup ? formatDate(g.clock.date) : report ? String(report.year) : undefined">
    <template v-if="setup">
      <section class="panel">
        <h2>Which Side Gets the Work</h2>
        <SettingSlider
          label="Offense / Defense"
          :model-value="plan.offense"
          :value-text="`${plan.offense}% / ${100 - plan.offense}%`"
          :baseline="defaults.offense"
          :baseline-title="TEAM_LINE"
          description="Whichever side gets more work improves more. The other side always gets some."
          low-label="All defense"
          high-label="All offense"
          @update:model-value="store.setCampPlan({ offense: $event })"
          @commit="store.save()"
        />
        <p class="hint">Special Teams gets {{ special }}%, from your Team Settings.<template v-if="bothWays"> Your men play both ways, so this decides which of their skills get the work.</template></p>
      </section>

      <section class="panel">
        <h2>Which Players Get the Work</h2>
        <p class="hint">100% to share out. Giving one group more takes it from the others.</p>
        <SettingSlider
          v-for="f in FOCUS"
          :key="f.key"
          :label="`${f.label} (${sizes[f.key]})`"
          :description="f.text"
          :model-value="plan.focus[f.key]"
          :value-text="`${plan.focus[f.key]}%`"
          :baseline="defaults.focus[f.key]"
          :baseline-title="TEAM_LINE"
          @update:model-value="store.setCampPlan({ group: f.key, value: $event })"
          @commit="store.save()"
        />
      </section>

      <section class="panel">
        <h2>Difficulty</h2>
        <SettingSlider
          label="How hard you work them"
          :model-value="plan.difficulty"
          :baseline="leagueDifficulty(g)"
          description="A harder camp teaches everybody more, and gets more of them hurt."
          low-label="Easy"
          high-label="Brutal"
          @update:model-value="store.setCampPlan({ difficulty: $event })"
          @commit="store.save()"
        />
      </section>

      <section class="panel controls">
        <p class="hint">Dotted lines show what your Team Settings call for. On Difficulty, it's the league average. Changes here are for this camp only.</p>
        <button class="btn primary go" :disabled="store.busy" @click="start">Start Training Camp</button>
        <button v-if="changed" class="btn" @click="store.setCampPlan('reset'); store.save()">Reset to defaults</button>
        <button class="btn" @click="router.push({ name: 'game' })">Back to Overview</button>
      </section>
    </template>

    <template v-else-if="report">
      <button class="btn go" @click="done">Close</button>
      <section class="panel">
        <p class="sum">Your camp was {{ hardness }}. {{ hurtLine }}</p>
      </section>
      <section v-for="x in groups" :key="x.title" class="panel">
        <h2>{{ x.title }}</h2>
        <p v-if="!x.notes.length" class="hint">{{ x.none }}</p>
        <ul v-else class="notes">
          <li v-for="n in x.notes" :key="`${n.kind}-${n.playerId}`">
            <button class="note" :style="teamWash(colorsOf(n.teamId))" @click="openCard(n)">
              <span class="mug"><PlayerFace :player-id="n.playerId" :colors="colorsOf(n.teamId)" :look="looks.get(n.playerId)" /></span>
              <span><span class="kind" :class="n.kind">{{ n.kind === 'shine' ? 'Standout' : n.kind === 'injury' ? 'Injury' : 'Disappointment' }}</span>{{ n.text }}</span>
            </button>
          </li>
        </ul>
      </section>
      <button class="btn go" @click="done">Close</button>
    </template>
    <section v-else class="panel"><p class="hint">Training Camp opens in July.</p><button class="btn" @click="done">Close</button></section>
  </MainScreen>
</template>

<style scoped>
.hint { margin: 4px 0; font-size: 12px; opacity: 0.8; line-height: 1.4; }
.controls { display: grid; gap: 8px; }
.sum { margin: 0; line-height: 1.45; }
.notes { list-style: none; margin: 0; padding: 0; }
.notes li + li { border-top: 1px solid var(--panel-light); }
.note { display: flex; align-items: center; gap: 10px; width: 100%; padding: 8px 4px; border: 0; background: none; color: var(--ink); font: inherit; font-size: 13px; line-height: 1.4; text-align: left; cursor: pointer; }
.mug { flex: none; width: 42px; background: radial-gradient(ellipse 120% 110% at 0% 0%, var(--wash-a), var(--wash-b) 40%, var(--wash-c) 75%, transparent); }
.kind { display: block; font-size: 11px; text-transform: uppercase; letter-spacing: 0.5px; }
.shine { color: var(--good); }
.injury { color: var(--bad); }
.struggle { color: var(--accent); }
</style>
