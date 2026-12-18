<script setup lang="ts">
import { computed, reactive, ref, shallowRef } from 'vue'
import SettingSlider from '@/components/ui/SettingSlider.vue'
import { LAB_YEARS, labBase, labDefaults, labTeamCount, marketOrder, runScenario, type LabConfig, type LabResult, type LabSettings, type MarketRow } from '@/engine/dev/rosterLab'
import type { GameState } from '@/types/game'
import { formatMoney } from '@/utils/format'

// DEV ONLY: Roster Lab (Jeff, Dec 18). A brand-new league's first offseason, run once per set of
// Team Settings on the same league, staff and players: the GM's board with each value taken
// apart, the owner's first options, his foundation picks (taking his GM's pick), what the GM
// brings him afterwards, and the roster he ends up with against the league. Shows actual
// ratings. Nothing is saved.

const year = ref(1983)
const seed = ref(11)
const teams = ref(labTeamCount(1983))
const ownerPicks = ref(6)
const onYear = () => (teams.value = labTeamCount(year.value))

const base = shallowRef<GameState | null>(null)
const baseKey = ref('')
const market = shallowRef<MarketRow[]>([])
const defaults = ref<LabSettings | null>(null)
const sets = reactive<Record<'A' | 'B', LabSettings | null>>({ A: null, B: null })
const results = reactive<Record<'A' | 'B', LabResult | null>>({ A: null, B: null })
const editing = ref<'A' | 'B'>('A')
const showing = ref<'A' | 'B' | 'compare'>('compare')
const status = ref('')
const busy = ref(false)

const cfg = (): LabConfig => ({ startYear: year.value, seed: seed.value, teamCount: teams.value, ownerPicks: ownerPicks.value })
const key = () => `${year.value}-${seed.value}-${teams.value}`
const tick = () => new Promise((r) => setTimeout(r, 30))

async function build() {
  busy.value = true
  status.value = 'Building the league…'
  await tick()
  try {
    base.value = labBase(cfg())
    baseKey.value = key()
    market.value = marketOrder(base.value)
    defaults.value = labDefaults(base.value)
    if (!sets.A) preset('A', 'offense')
    if (!sets.B) preset('B', 'defense')
    results.A = results.B = null
    status.value = ''
  } finally {
    busy.value = false
  }
}

type Preset = 'default' | 'offense' | 'defense'
function preset(which: 'A' | 'B', p: Preset) {
  const d = defaults.value
  if (!d) return
  sets[which] = p === 'default' ? { ...d }
    : p === 'offense' ? { ...d, offense: 100, defense: 0, specialTeams: 0, offensivePhilosophy: 100, defensivePhilosophy: 100, scoutingBudget: 100, coachingSupportBudget: 100 }
    : { ...d, offense: 0, defense: 100, specialTeams: 0, offensivePhilosophy: 0, defensivePhilosophy: 0, scoutingBudget: 100, coachingSupportBudget: 100 }
}

async function run() {
  if (!base.value || baseKey.value !== key()) await build()
  busy.value = true
  try {
    for (const which of ['A', 'B'] as const) {
      const x = sets[which]
      if (!x || !base.value) continue
      status.value = `Running ${which}…`
      await tick()
      results[which] = runScenario(base.value, cfg(), { ...x })
    }
    status.value = ''
  } finally {
    busy.value = false
  }
}

const current = computed(() => sets[editing.value])
const allocationTotal = computed(() => (current.value ? current.value.offense + current.value.defense + current.value.specialTeams : 0))
const view = computed(() => (showing.value === 'compare' ? null : results[showing.value]))
const both = computed(() => (results.A && results.B ? { A: results.A, B: results.B } : null))
const f0 = (v: number) => v.toFixed(0)
const f1 = (v: number) => v.toFixed(1)
const signed = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(1)}`
</script>

<template>
  <section class="panel">
    <h3 class="title">Roster Lab</h3>
    <p class="hint">A brand-new league's first offseason, once per settings set, on the same league, staff and players · actual ratings shown · nothing is saved</p>
    <div class="grid">
      <label>Start year
        <select v-model.number="year" class="chip" @change="onYear"><option v-for="y in LAB_YEARS" :key="y" :value="y">{{ y }}</option></select>
      </label>
      <label>Seed <input v-model.number="seed" type="number" class="num" /></label>
      <label>Teams <input v-model.number="teams" type="number" min="4" max="50" class="num" /></label>
      <label>Owner picks (GM's choice) <input v-model.number="ownerPicks" type="number" min="2" max="40" class="num" /></label>
      <label>&nbsp;<button class="btn small" :disabled="busy" @click="build">Build league</button></label>
      <label>&nbsp;<button class="btn small" :disabled="busy || !sets.A" @click="run">Run A and B</button></label>
    </div>
    <p v-if="status" class="hint working">{{ status }} (about 15 s each)</p>
  </section>

  <section v-if="current" class="panel">
    <div class="tabs">
      <button v-for="w in (['A', 'B'] as const)" :key="w" class="chip" :class="{ on: editing === w }" @click="editing = w">Settings {{ w }}</button>
      <span class="spacer" />
      <button class="chip" @click="preset(editing, 'default')">League default</button>
      <button class="chip" @click="preset(editing, 'offense')">Offense/Pass</button>
      <button class="chip" @click="preset(editing, 'defense')">Defense/Run</button>
    </div>
    <p class="hint">Team Philosophy is scaled to 100 when run (now {{ allocationTotal }}).</p>
    <SettingSlider v-model="current.offense" label="Offense" :baseline="defaults?.offense" />
    <SettingSlider v-model="current.defense" label="Defense" :baseline="defaults?.defense" />
    <SettingSlider v-model="current.specialTeams" label="Special Teams" :baseline="defaults?.specialTeams" />
    <SettingSlider v-model="current.offensivePhilosophy" label="Offensive philosophy" low-label="Run" high-label="Pass" :baseline="defaults?.offensivePhilosophy" />
    <SettingSlider v-model="current.defensivePhilosophy" label="Defensive philosophy" low-label="Stop the run" high-label="Stop the pass" :baseline="defaults?.defensivePhilosophy" />
    <SettingSlider v-model="current.winNowVsFuture" label="Win Now vs Future" low-label="Win now" high-label="Future" :baseline="defaults?.winNowVsFuture" />
    <SettingSlider v-model="current.depthVsStarPower" label="Depth vs Star Power" low-label="Depth" high-label="Stars" :baseline="defaults?.depthVsStarPower" />
    <SettingSlider v-model="current.scoutingBudget" label="Scouting budget" :baseline="defaults?.scoutingBudget" />
    <SettingSlider v-model="current.coachingSupportBudget" label="Coaching support budget" :baseline="defaults?.coachingSupportBudget" />
    <SettingSlider v-model="current.playerCompensation" label="Player compensation" :baseline="defaults?.playerCompensation" />
  </section>

  <section v-if="results.A || results.B" class="panel">
    <div class="tabs">
      <button class="chip" :class="{ on: showing === 'compare' }" @click="showing = 'compare'">Compare</button>
      <button v-for="w in (['A', 'B'] as const)" :key="w" class="chip" :class="{ on: showing === w }" :disabled="!results[w]" @click="showing = w">Result {{ w }}</button>
    </div>

    <template v-if="showing === 'compare' && both">
      <h4>Units at the Preseason</h4>
      <p class="hint">Rank: average rank of the starters across the unit's positions (1 = best of {{ both.A.teams }}). Pass/Run: starters' actual, mine − league median team.</p>
      <div class="scroll">
        <table>
          <thead><tr><th>Unit</th><th>A rank</th><th>B rank</th><th>A pass</th><th>B pass</th><th>A run</th><th>B run</th></tr></thead>
          <tbody>
            <tr v-for="(u, i) in both.A.units" :key="u.unit">
              <td>{{ u.unit }}</td><td>{{ f1(u.rank) }}</td><td>{{ f1(both.B.units[i]!.rank) }}</td>
              <td>{{ signed(u.pass - u.passLeague) }}</td><td>{{ signed(both.B.units[i]!.pass - both.B.units[i]!.passLeague) }}</td>
              <td>{{ signed(u.run - u.runLeague) }}</td><td>{{ signed(both.B.units[i]!.run - both.B.units[i]!.runLeague) }}</td>
            </tr>
            <tr><td>Payroll</td><td colspan="3">{{ formatMoney(both.A.payroll) }} (#{{ both.A.payrollRank }})</td><td colspan="3">{{ formatMoney(both.B.payroll) }} (#{{ both.B.payrollRank }})</td></tr>
          </tbody>
        </table>
      </div>
      <h4>Positions</h4>
      <div class="scroll">
        <table>
          <thead><tr><th>Pos</th><th>A n</th><th>A rank</th><th>B n</th><th>B rank</th></tr></thead>
          <tbody>
            <tr v-for="(p, i) in both.A.positions" :key="p.position">
              <td>{{ p.position }}</td><td>{{ p.count }}</td><td>{{ p.rank }}</td><td>{{ both.B.positions[i]!.count }}</td><td>{{ both.B.positions[i]!.rank }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <h4>Foundation picks</h4>
      <div class="scroll">
        <table>
          <thead><tr><th>#</th><th>A</th><th>B</th></tr></thead>
          <tbody>
            <tr v-for="(p, i) in both.A.picks" :key="p.n"><td>{{ p.n }}</td><td>{{ p.position }}</td><td>{{ both.B.picks[i]?.position ?? '—' }}</td></tr>
          </tbody>
        </table>
      </div>
    </template>
    <p v-else-if="showing === 'compare'" class="hint">Run both to compare.</p>

    <template v-if="view">
      <h4>First options</h4>
      <div class="scroll">
        <table>
          <thead><tr><th>Player</th><th>Pos</th><th>Value</th><th>Actual</th><th>Salary</th><th>Yrs</th><th class="left">Tags</th></tr></thead>
          <tbody>
            <tr v-for="o in view.firstOptions" :key="o.name" :class="{ pick: o.suggested }">
              <td class="name">{{ o.name }}</td><td>{{ o.position }}</td><td>{{ f0(o.value) }}</td><td>{{ f0(o.actual) }}</td><td>{{ formatMoney(o.salary) }}</td><td>{{ o.years }}</td><td class="left">{{ o.tags.join(', ') }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <h4>Foundation picks (GM's choice)</h4>
      <p class="hint">Before: his value when offered. After: once he's on the roster (the staff take their own look).</p>
      <div class="scroll">
        <table>
          <thead><tr><th>#</th><th>Player</th><th>Pos</th><th>Before</th><th>After</th><th>Actual</th><th>Salary</th><th class="left">Options</th></tr></thead>
          <tbody>
            <tr v-for="p in view.picks" :key="p.n">
              <td>{{ p.n }}</td><td class="name">{{ p.name }}</td><td>{{ p.position }}</td><td>{{ f0(p.before) }}</td>
              <td>{{ f0(p.after) }} <span class="meta">{{ signed(p.after - p.before) }}</span></td><td>{{ f0(p.actual) }}</td><td>{{ formatMoney(p.salary) }}</td><td class="left">{{ p.options }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <h4>After Free Agency</h4>
      <template v-if="view.gmTrades.length"><p v-for="t in view.gmTrades" :key="t" class="hint">{{ t }}</p></template>
      <p v-else class="hint">No trades brought to the owner.</p>

      <h4>Roster at the Preseason</h4>
      <div class="scroll">
        <table>
          <thead><tr><th>Pos</th><th>Players</th><th>Starters</th><th>Mine</th><th>League</th><th>Rank</th><th>League pay</th></tr></thead>
          <tbody>
            <tr v-for="p in view.positions" :key="p.position">
              <td>{{ p.position }}</td><td>{{ p.count }}</td><td>{{ p.starters }}</td><td>{{ f1(p.mine) }}</td><td>{{ f1(p.league) }}</td><td>{{ p.rank }}</td><td>{{ p.pay.toFixed(2) }}×</td>
            </tr>
          </tbody>
        </table>
      </div>

      <h4>The GM's board as Free Agency opens</h4>
      <p class="hint">Value = Football (Cap × Pos × Unit) + Age + Dur + Chr + Fame. Cap blends the expected Pass and Run by PW (this side's pass weight); Exp is how much of what the GM saw he trusts (the rest is pulled to the typical player at the position). Pos = positional importance × the GM's own positional view. Unit = Team Philosophy weight.</p>
      <div class="scroll">
        <table>
          <thead><tr><th>Player</th><th>Pos</th><th>Age</th><th>Actual</th><th>Pass</th><th>Run</th><th>Cert</th><th>Exp</th><th>PW</th><th>Cap</th><th>Pos×</th><th>Unit</th><th>Football</th><th>Age±</th><th>Dur</th><th>Chr</th><th>Fame</th><th>Value</th><th>Asks</th></tr></thead>
          <tbody>
            <tr v-for="b in view.board" :key="b.id">
              <td class="name">{{ b.name }}</td><td>{{ b.position }}</td><td>{{ b.age }}</td><td>{{ f0(b.actual) }}</td>
              <td>{{ b.parts.pass }}</td><td>{{ b.parts.run }}</td><td>{{ b.parts.certainty }}</td><td>{{ b.parts.expect.toFixed(2) }}</td><td>{{ b.parts.passWeight.toFixed(2) }}</td>
              <td>{{ f1(b.parts.capability) }}</td><td>{{ b.parts.position.toFixed(2) }}</td><td>{{ b.parts.unit.toFixed(2) }}</td><td>{{ f1(b.parts.football) }}</td>
              <td>{{ signed(b.parts.age) }}</td><td>{{ signed(b.parts.durability) }}</td><td>{{ signed(b.parts.character) }}</td><td>{{ signed(b.parts.fame) }}</td>
              <td><b>{{ f1(b.value) }}</b></td><td>{{ formatMoney(b.asking) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </section>

  <section v-if="market.length" class="panel">
    <h4>Market order (any settings)</h4>
    <p class="hint">Who the market reaches first: each player's own idea of his worth (with pay by position once football is two-platoon). The owner's foundation options no longer come from this order; his GM's board does.</p>
    <div class="scroll">
      <table>
        <thead><tr><th>#</th><th>Player</th><th>Pos</th><th>Actual</th><th>Asks</th></tr></thead>
        <tbody>
          <tr v-for="m in market" :key="m.rank"><td>{{ m.rank }}</td><td class="name">{{ m.name }}</td><td>{{ m.position }}</td><td>{{ m.actual }}</td><td>{{ formatMoney(m.asking) }}</td></tr>
        </tbody>
      </table>
    </div>
  </section>
  <section v-if="!base" class="panel"><p class="hint">Build a league to start. It takes a few seconds; each run about 15 s.</p></section>
</template>

<style scoped>
.title { margin: 0 0 4px; color: var(--accent); font-size: 14px; }
h4 { margin: 12px 0 4px; font-size: 12px; color: var(--accent); }
.hint { font-size: 11px; opacity: 0.75; margin: 2px 0 8px; }
.working { color: var(--accent); opacity: 1; }
.grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 12px; font-size: 12px; }
.grid label { display: grid; gap: 2px; }
.num { width: 100%; background: var(--panel); color: var(--ink); border: 1px solid var(--panel-light); font: inherit; padding: 2px 6px; box-sizing: border-box; }
.chip { background: var(--panel); color: var(--ink); border: 1px solid var(--panel-light); font: inherit; font-size: 12px; padding: 2px 6px; color-scheme: dark; }
.chip.on { border-color: var(--accent); color: var(--accent); }
.tabs { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-bottom: 6px; }
.spacer { flex: 1; }
.scroll { overflow-x: auto; }
table { border-collapse: collapse; font-size: 11px; width: 100%; }
th, td { padding: 2px 6px; text-align: right; white-space: nowrap; border-bottom: 1px solid var(--panel-light); }
th:first-child, td:first-child, .left { text-align: left; }
td.name { max-width: 120px; overflow: hidden; text-overflow: ellipsis; text-align: left; }
tr.pick td { color: var(--accent); }
.meta { opacity: 0.6; font-size: 10px; }
</style>
