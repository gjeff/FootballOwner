<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue'
import { getEra } from '@/data/eras'
import { useGameStore } from '@/stores/game'
import { buildOptions } from '@/engine/league/difficulty'
import { createNewGame } from '@/engine/league/newGame'
import { teamFullName } from '@/engine/league/teamNames'
import { positionPairLabel } from '@/engine/league/positions'
import { actualPassRun, skillOf, viewFor } from '@/engine/scouting/perception'
import { buildFoundingRosters, finishYear, hireStaffAsSuggested, SUPPORTED } from '@/engine/testSupport'
import { EVALUATOR_COLORS, EVALUATOR_LABELS } from '@/engine/scouting/rosterView'
import type { GameState } from '@/types/game'
import type { Evaluator } from '@/types/scouting'

// DEV ONLY: Simulation Testing - Evaluators (Jeff, Dec 13). One franchise's roster with each
// player's ACTUAL Pass and Run beside what the scouts, GM and coaches think, to check that the
// evaluators' persistent biases are big enough to matter over a season and that their combined
// views don't converge on the truth. Works on the loaded save or a fresh league played forward a
// few seasons; nothing is saved.

const game = useGameStore()
const source = ref<'save' | 'fresh'>(game.state ? 'save' : 'fresh')
const freshYear = ref(1890)
const freshSeed = ref(7)
const seasons = ref(0)
const fresh = shallowRef<GameState | null>(null)
const building = ref(false)

async function build() {
  building.value = true
  await new Promise((r) => setTimeout(r, 0))
  try {
    const era = getEra(freshYear.value)
    // A brand-new league's rosters are built in its first Free Agency: build them now.
    let s = buildFoundingRosters(hireStaffAsSuggested(createNewGame({ startYear: era.year, cityId: era.takeover ? 'green-bay-wi' : 'canton-oh', teamLocationName: 'Home', leagueName: 'Test League', teamCount: era.teams.default, options: buildOptions('normal', era) }, freshSeed.value)))
    for (let i = 0; i < seasons.value; i++) s = hireStaffAsSuggested(finishYear(s, SUPPORTED))
    fresh.value = s
  } finally {
    building.value = false
  }
}
if (source.value === 'fresh') void build()

// The saved league on this device (the UI Kit has none open), as on Simulation Testing.
onMounted(() => game.checkSave())
const loading = ref(false)
async function loadSave() {
  loading.value = true
  try {
    if (await game.continueGame()) {
      source.value = 'save'
      teamId.value = ''
    }
  } finally {
    loading.value = false
  }
}

const league = computed<GameState | null>(() => (source.value === 'save' ? game.state : fresh.value))
const teams = computed(() => (league.value?.franchises ?? []).map((f) => ({ id: f.id, name: teamFullName(f) })))
const teamId = ref('')
const team = computed(() => teamId.value || league.value?.userFranchiseId || teams.value[0]?.id || '')
const metric = ref<'pass' | 'run'>('run')

const WHO: Evaluator[] = ['scout', 'gm', 'coach']
const rows = computed(() => {
  const s = league.value
  if (!s || !team.value) return []
  const views = { ...s.scouting.views[team.value] }
  return s.players
    .filter((p) => p.teamId === team.value)
    .map((p) => {
      const v = viewFor(s, views, team.value, p, true)
      const actual = actualPassRun(p)[metric.value]
      const seen = Object.fromEntries(WHO.map((w) => [w, v[w] ? v[w]![metric.value] : null])) as Record<Evaluator, number | null>
      const bias = Object.fromEntries(WHO.map((w) => [w, v[w] ? v[w]!.bias[metric.value] : null])) as Record<Evaluator, number | null>
      return { id: p.id, name: `${p.firstName} ${p.lastName}`, pos: positionPairLabel(s, p.position, p.secondaryPosition), actual: Math.round(actual), seen, bias, certainty: v.coach?.certainty ?? v.scout?.certainty ?? 0 }
    })
    .sort((a, b) => b.actual - a.actual)
})

/** Mean absolute error and mean signed bias per evaluator, plus how often each ranks pairs of players the right way round. */
const summary = computed(() =>
  WHO.map((w) => {
    const have = rows.value.filter((r) => r.seen[w] !== null)
    const err = have.length ? have.reduce((t, r) => t + Math.abs(r.seen[w]! - r.actual), 0) / have.length : null
    const bias = have.length ? have.reduce((t, r) => t + Math.abs(r.bias[w] ?? 0), 0) / have.length : null
    let right = 0
    let pairs = 0
    for (let i = 0; i < have.length; i++) for (let j = i + 1; j < have.length; j++) {
      const a = have[i]!
      const b = have[j]!
      if (a.actual === b.actual) continue
      pairs++
      if (Math.sign(a.seen[w]! - b.seen[w]!) === Math.sign(a.actual - b.actual)) right++
    }
    const s = league.value
    return { who: w, n: have.length, err, bias, order: pairs ? right / pairs : null, skill: s && team.value ? Math.round(skillOf(s, team.value, w)) : null }
  }),
)
const fmt = (v: number | null, d = 1) => (v === null ? '—' : v.toFixed(d))
const diff = (r: { actual: number }, v: number | null) => (v === null ? '' : `${v - r.actual > 0 ? '+' : ''}${v - r.actual}`)
</script>

<template>
  <section class="panel">
    <h3 class="title">Evaluator Testing</h3>
    <p class="hint">Actual values beside each evaluator's perception · a copy of the league · nothing is saved</p>
    <div class="grid">
      <label>League
        <select v-model="source" class="chip">
          <option value="save" :disabled="!game.state">Saved league{{ game.state ? ` (${game.state.clock.leagueYear})` : '' }}</option>
          <option value="fresh">Fresh league</option>
        </select>
      </label>
      <!-- Opened from the UI Kit, no game is loaded yet: load the save from this device. -->
      <label v-if="!game.state && game.hasSave">Saved league
        <button class="btn small" :disabled="loading" @click="loadSave">{{ loading ? 'Loading…' : 'Load save' }}</button>
      </label>
      <label>Team
        <select v-model="teamId" class="chip">
          <option value="">{{ league?.userFranchiseId ? "Owner's team" : 'First team' }}</option>
          <option v-for="t in teams" :key="t.id" :value="t.id">{{ t.name }}</option>
        </select>
      </label>
      <template v-if="source === 'fresh'">
        <label>Start year
          <select v-model.number="freshYear" class="chip"><option :value="1890">1890</option><option :value="1920">1920</option><option :value="2026">2026</option></select>
        </label>
        <label>Seed <input v-model.number="freshSeed" type="number" class="num" /></label>
        <label>Seasons played <input v-model.number="seasons" type="number" min="0" max="10" class="num" /></label>
        <label>&nbsp;<button class="btn small" :disabled="building" @click="build">{{ building ? 'Building…' : 'Build' }}</button></label>
      </template>
      <label>Show
        <select v-model="metric" class="chip"><option value="run">Run</option><option value="pass">Pass</option></select>
      </label>
    </div>
  </section>

  <section v-if="rows.length" class="panel">
    <div class="scroll">
    <table>
      <thead><tr><th>Evaluator</th><th>Skill</th><th>N</th><th>Error</th><th>|Bias|</th><th>Order</th></tr></thead>
      <tbody>
        <tr v-for="x in summary" :key="x.who">
          <td :style="{ color: EVALUATOR_COLORS[x.who] }">{{ EVALUATOR_LABELS[x.who] }}</td>
          <td>{{ x.skill ?? '—' }}</td><td>{{ x.n }}</td><td>{{ fmt(x.err) }}</td><td>{{ fmt(x.bias) }}</td>
          <td>{{ x.order === null ? '—' : `${Math.round(x.order * 100)}%` }}</td>
        </tr>
      </tbody>
    </table>
    </div>
    <p class="hint">Skill: the evaluator's actual judgment (scouts: from the budget). Error: average distance from the actual value. |Bias|: the persistent misjudgment carried into every look. Order: share of player pairs ranked the right way round.</p>
  </section>

  <section v-if="rows.length" class="panel">
    <div class="scroll">
      <table>
        <thead>
          <tr><th>Player</th><th>Pos</th><th>Actual</th><th v-for="w in WHO" :key="w" :style="{ color: EVALUATOR_COLORS[w] }">{{ EVALUATOR_LABELS[w] }}</th><th>Cert.</th></tr>
        </thead>
        <tbody>
          <tr v-for="r in rows" :key="r.id">
            <td class="name">{{ r.name }}</td><td>{{ r.pos }}</td><td>{{ r.actual }}</td>
            <td v-for="w in WHO" :key="w">{{ r.seen[w] ?? '—' }} <span class="meta">{{ diff(r, r.seen[w]) }}</span></td>
            <td>{{ r.certainty }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
  <section v-else class="panel"><p class="hint">{{ building ? 'Building the league…' : 'No roster to show.' }}</p></section>
</template>

<style scoped>
.title { margin: 0 0 4px; color: var(--accent); font-size: 14px; }
.hint { font-size: 11px; opacity: 0.75; margin: 2px 0 8px; }
.grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 12px; font-size: 12px; }
.grid label { display: grid; gap: 2px; }
.num { width: 100%; background: var(--panel); color: var(--ink); border: 1px solid var(--panel-light); font: inherit; padding: 2px 6px; box-sizing: border-box; }
.chip { background: var(--panel); color: var(--ink); border: 1px solid var(--panel-light); font: inherit; font-size: 12px; padding: 2px 6px; color-scheme: dark; }
.scroll { overflow-x: auto; }
table { border-collapse: collapse; font-size: 11px; width: 100%; }
th, td { padding: 2px 6px; text-align: right; white-space: nowrap; border-bottom: 1px solid var(--panel-light); }
th:first-child, td:first-child { text-align: left; }
td.name { max-width: 120px; overflow: hidden; text-overflow: ellipsis; }
.meta { opacity: 0.6; font-size: 10px; }
</style>
