<script setup lang="ts">
import { computed, onMounted, ref, shallowRef, watch } from 'vue'
import { getCity } from '@/data/cities'
import { getEra } from '@/data/eras'
import { ENGINE_VERSION } from '@/data/sim'
import CollapsibleSection from '@/components/ui/CollapsibleSection.vue'
import { useGameStore } from '@/stores/game'
import { buildOptions } from '@/engine/league/difficulty'
import { createNewGame } from '@/engine/league/newGame'
import { buildFoundingRosters, readyToPlay } from '@/engine/testSupport'
import { teamFullName } from '@/engine/league/teamNames'
import { METRIC_LABELS, runSeries, simulateOne, summarize, SUMMARY_METRICS, toCsv, type HarnessOptions, type HarnessSummary, type HarnessTeams } from '@/engine/sim/harness'
import type { GameResult, StatLine } from '@/engine/sim/types'
import type { GameState } from '@/types/game'

// DEV ONLY: Simulation Testing - Gameplay (Football Simulation Engine §16). Runs the real engine
// on an isolated copy of the loaded league (or a fresh 1890, 1920, 1966 or 1983 league): independent games, each
// with its own reproducible seed. Nothing is written to the save. Unlike the game screens,
// sections here open independently (no provideAccordion) so results can be compared side by side.

const game = useGameStore()

const source = ref<'save' | 'fresh'>(game.state ? 'save' : 'fresh')
// A fresh league founds a default league of that start year, from the Canton-area city its era lists first.
const FRESH_YEARS = [1890, 1920, 1933, 1966, 1983] as const
const freshYear = ref<(typeof FRESH_YEARS)[number]>(1890)
const sourceKey = computed({
  get: () => (source.value === 'save' ? 'save' : `fresh-${freshYear.value}`),
  set: (v: string) => {
    if (v === 'save') return void (source.value = 'save')
    const year = Number(v.slice(6)) as (typeof FRESH_YEARS)[number]
    if (year !== freshYear.value) fresh.value = null
    freshYear.value = year
    source.value = 'fresh'
    if (!fresh.value) regenerate()
  },
})
const freshSeed = ref(7)
const fresh = shallowRef<GameState | null>(null)
const league = computed<GameState | null>(() => (source.value === 'save' ? game.state : fresh.value))
// The saved league on this device, as of its last save: enacted rules, rosters and perceptions. Pending
// rule changes don't count until they take effect at the Start of League Year.
onMounted(() => game.checkSave())
const loading = ref(false)
async function loadSave() {
  loading.value = true
  try {
    if (await game.continueGame()) {
      source.value = 'save'
      homeId.value = ''
      awayId.value = ''
    }
  } finally {
    loading.value = false
  }
}
watch(source, (v) => {
  if (v === 'fresh' && !fresh.value) fresh.value = makeFresh(freshSeed.value)
}, { immediate: true })

function makeFresh(seed: number): GameState {
  const era = getEra(freshYear.value)
  // The owner's city: Canton where the era has it, else the first city with a single franchise.
  const slots = era.takeover?.slots ?? []
  const cityId = era.cityIds.includes('canton-oh') ? 'canton-oh' : (era.cityIds.find((id) => slots.filter((x) => x === id).length === 1) ?? era.cityIds[0]!)
  // A brand-new league's rosters are built in its first Free Agency: build them now (no-op for an established league).
  return buildFoundingRosters(createNewGame({ startYear: era.year, cityId, teamLocationName: getCity(cityId).name, leagueName: 'Test League', teamCount: era.teams.default, options: buildOptions('normal', era) }, seed))
}
function regenerate() {
  fresh.value = makeFresh(freshSeed.value)
  homeId.value = ''
  awayId.value = ''
}

const teams = computed(() => (league.value?.franchises ?? []).map((f) => ({ id: f.id, name: teamFullName(f) })))
const homeId = ref('')
const awayId = ref('')
const home = computed(() => homeId.value || teams.value[0]?.id || '')
const away = computed(() => awayId.value || teams.value.find((t) => t.id !== home.value)?.id || '')
const SIDE_NAMES: Record<string, string> = { 'avg-home': 'Average home', 'avg-away': 'Average away', Home: 'Home teams', Away: 'Away teams' }
const nameOf = (id: string) => teams.value.find((t) => t.id === id)?.name ?? SIDE_NAMES[id] ?? id
// Who plays: the chosen pair, a random pair each game, or two hypothetical medium teams.
const matchups = ref<HarnessTeams>('pair')
const MATCHUP_LABELS: Record<HarnessTeams, string> = { pair: 'Chosen teams', random: 'Random teams each game', average: 'Two average teams' }

const games = ref(100)
const seed = ref(1)
const alternate = ref(true)

const running = ref(false)
const done = ref(0)
const results = shallowRef<GameResult[]>([])
const summary = shallowRef<HarnessSummary | null>(null)
const elapsedMs = ref(0)
let options: HarnessOptions | null = null
/** The copy the last run was played on: a save whose rosters aren't filled yet gets them for the test. */
const played = shallowRef<GameState | null>(null)
const error = ref<string | null>(null)

async function run() {
  const save = league.value
  if (!save || (matchups.value === 'pair' && (!home.value || !away.value || home.value === away.value))) return
  options = { homeId: home.value, awayId: away.value, teams: matchups.value, games: Math.max(1, Math.min(5000, Math.round(games.value))), seed: Math.round(seed.value), alternateHome: alternate.value }
  running.value = true
  error.value = null
  done.value = 0
  results.value = []
  summary.value = null
  trace.value = null
  const started = performance.now()
  const all: GameResult[] = []
  try {
    await new Promise((r) => setTimeout(r, 0)) // show "Running" before any rosters are built
    const s = (played.value = readyToPlay(save))
    for (const slice of runSeries(s, options, 20)) {
      all.push(...slice)
      done.value = all.length
      await new Promise((r) => setTimeout(r, 0)) // keep the screen responsive
    }
    elapsedMs.value = Math.round(performance.now() - started)
    results.value = all
    summary.value = summarize(all, options.homeId, options.awayId, options.teams !== 'pair')
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
    throw e // still in the console, with its trace
  } finally {
    running.value = false
  }
}

// ---- Detailed trace: replay one game alone from its seed ----
const trace = shallowRef<GameResult | null>(null)
const traceIndex = ref(0)
function openTrace(i: number) {
  const s = played.value
  if (!s || !options) return
  traceIndex.value = i
  trace.value = simulateOne(s, options, i, true)
}

const playerNames = computed(() => {
  const m = new Map<string, string>()
  for (const p of (played.value ?? league.value)?.players ?? []) m.set(p.id, `${p.firstName} ${p.lastName}`)
  return m
})
const teamOfPlayer = computed(() => {
  const m = new Map<string, string>()
  for (const c of trace.value?.condition ?? []) m.set(c.playerId, c.teamId)
  return m
})
const STAT_COLUMNS: [keyof StatLine, string][] = [
  ['snapsOff', 'Off'], ['snapsDef', 'Def'], ['rushAtt', 'Att'], ['rushYds', 'Yds'], ['rushTd', 'TD'], ['passAtt', 'PA'], ['passComp', 'PC'], ['passYds', 'PYd'],
  ['tackles', 'Tkl'], ['fumbles', 'Fum'], ['fumblesLost', 'Lost'], ['punts', 'Punt'], ['fga', 'FGA'], ['fgm', 'FGM'], ['penalties', 'Pen'],
]
function boxFor(teamId: string) {
  const t = trace.value
  if (!t) return []
  return Object.entries(t.playerStats)
    .filter(([id]) => teamOfPlayer.value.get(id) === teamId)
    .map(([id, st]) => ({ id, name: playerNames.value.get(id) ?? id.replace(/^avg-(home|away)-/, 'Avg '), st }))
    .sort((a, b) => (b.st.rushYds ?? 0) + (b.st.tackles ?? 0) * 3 - ((a.st.rushYds ?? 0) + (a.st.tackles ?? 0) * 3))
}
const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`
const downText = (p: GameResult['plays'][number]) => (p.down ? `${p.down}&${p.toGo}` : '')

// ---- Export ----
function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
/** Fresh random seeds for both the league and the run (and a new league when testing on a fresh one). */
function newSeeds() {
  const r = () => Math.floor(Math.random() * 1_000_000)
  seed.value = r()
  if (source.value === 'fresh') {
    freshSeed.value = r()
    regenerate()
  }
}
const oneIn = (count: number, games: number) => (count ? `1 in ${Math.round(games / count).toLocaleString()}` : '')

const exportCsv = () => download(`sim-${options?.seed ?? 0}.csv`, toCsv(results.value), 'text/csv')
const exportJson = () => download(`sim-${options?.seed ?? 0}.json`, JSON.stringify({ engineVersion: ENGINE_VERSION, options: { ...options, tweak: undefined }, summary: summary.value }, null, 1), 'application/json')
const exportTrace = () => trace.value && download(`sim-game-${traceIndex.value}.json`, JSON.stringify(trace.value, null, 1), 'application/json')

const fmt = (v: number | undefined) => (v === undefined ? '' : Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(2))
</script>

<template>
  <section class="panel">
    <h3 class="title">Simulation Testing</h3>
    <p class="hint">Engine v{{ ENGINE_VERSION }} · independent games on a copy of the league · nothing is saved</p>
    <div class="grid">
      <label>League
        <select v-model="sourceKey" class="chip">
          <option value="save" :disabled="!game.state">Saved league{{ game.state ? ` (${game.state.clock.leagueYear})` : '' }}</option>
          <option v-for="y in FRESH_YEARS" :key="y" :value="`fresh-${y}`">Fresh {{ y }} league</option>
        </select>
      </label>
      <label v-if="!game.state && game.hasSave">Saved league
        <button class="btn small" :disabled="loading" @click="loadSave">{{ loading ? 'Loading…' : 'Load save' }}</button>
      </label>
      <label v-if="source === 'fresh'">League seed
        <span class="inline"><input v-model.number="freshSeed" type="number" class="num" /><button class="btn small" @click="regenerate">New</button></span>
      </label>
      <label class="wide">Teams
        <select v-model="matchups" class="chip">
          <option v-for="(label, key) in MATCHUP_LABELS" :key="key" :value="key">{{ label }}</option>
        </select>
      </label>
      <label v-if="matchups === 'pair'">Home
        <select v-model="homeId" class="chip">
          <option value="">{{ nameOf(home) }}</option>
          <option v-for="t in teams" :key="t.id" :value="t.id">{{ t.name }}</option>
        </select>
      </label>
      <label v-if="matchups === 'pair'">Away
        <select v-model="awayId" class="chip">
          <option value="">{{ nameOf(away) }}</option>
          <option v-for="t in teams" :key="t.id" :value="t.id">{{ t.name }}</option>
        </select>
      </label>
      <label>Games <input v-model.number="games" type="number" min="1" max="5000" class="num" /></label>
      <label>Seed <input v-model.number="seed" type="number" class="num" /></label>
      <label v-if="matchups === 'pair'" class="check"><input v-model="alternate" type="checkbox" /> Alternate home</label>
    </div>
    <p v-if="matchups === 'random'" class="hint">Each game draws two different teams of the league, so the averages are league-wide. Columns are home and away.</p>
    <p v-if="matchups === 'average'" class="hint">Two hypothetical medium teams under this league's rules: each depth-chart slot is the league average for that slot, with an average coach. Each game borrows a random franchise's city for weather and crowd.</p>
    <div class="actions">
      <button class="btn primary" :disabled="running || !league || (matchups === 'pair' && home === away)" @click="run">{{ running ? `Running ${done}/${games}` : 'Run' }}</button>
      <button class="btn small" :disabled="running" @click="newSeeds">New seeds</button>
      <button class="btn small" :disabled="!results.length" @click="exportCsv">CSV</button>
      <button class="btn small" :disabled="!summary" @click="exportJson">JSON</button>
    </div>
    <p v-if="error" class="error">The run stopped: {{ error }}. Details are in the console.</p>
    <div v-if="running" class="bar"><div :style="{ width: `${(100 * done) / Math.max(1, games)}%` }" /></div>
  </section>

  <template v-if="summary">
    <section class="panel">
      <div class="row"><span>{{ summary.games }} games in {{ (elapsedMs / 1000).toFixed(1) }}s</span><span>Home {{ summary.homeWins }} · Away {{ summary.awayWins }} · Ties {{ summary.ties }}</span></div>
      <div class="row" v-for="t in summary.teams" :key="t.teamId"><span>{{ nameOf(t.teamId) }}</span><span>{{ t.wins }}-{{ t.losses }}-{{ t.ties }} · {{ (t.points / summary.games).toFixed(1) }} pts/g</span></div>
    </section>

    <CollapsibleSection id="averages" title="Per team-game averages">
      <div class="scroll">
        <table>
          <thead><tr><th></th><th>{{ nameOf(summary.teams[0].teamId).split(' ')[0] }}</th><th>{{ nameOf(summary.teams[1].teamId).split(' ')[0] }}</th><th>Both</th></tr></thead>
          <tbody>
            <tr v-for="k in SUMMARY_METRICS" :key="k"><td>{{ METRIC_LABELS[k] }}</td><td>{{ fmt(summary.teams[0].avg[k]) }}</td><td>{{ fmt(summary.teams[1].avg[k]) }}</td><td>{{ fmt(summary.league[k]) }}</td></tr>
          </tbody>
        </table>
      </div>
    </CollapsibleSection>

    <CollapsibleSection id="distributions" title="Distributions">
      <div v-for="d in summary.distributions" :key="d.label" class="dist">
        <div class="dist-title">{{ d.label }}</div>
        <div v-for="b in d.buckets" :key="b.label" class="dist-row">
          <span class="dist-label">{{ b.label }}</span>
          <span class="dist-bar"><span :style="{ width: `${Math.min(100, b.share * 100)}%` }" /></span>
          <span class="dist-value">{{ (b.share * 100).toFixed(1) }}%</span>
        </div>
      </div>
    </CollapsibleSection>

    <CollapsibleSection id="injury-summary" title="Injuries">
      <div class="scroll">
        <table>
          <thead><tr><th></th><th>Count</th><th>Per game</th><th>Games</th></tr></thead>
          <tbody>
            <tr v-for="r in summary.injuries" :key="r.label" :class="{ subset: r.subset, total: r.label === 'Total' }">
              <td>{{ r.label }}</td><td>{{ r.count }}</td><td>{{ r.perGame.toFixed(3) }}</td><td>{{ oneIn(r.count, summary.games) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="hint">Per game counts both teams. Catastrophic incidents are separate from the severity rows.</p>
    </CollapsibleSection>

    <CollapsibleSection id="games" title="Games (tap for a detailed trace)">
      <div class="scroll games">
        <button v-for="(g, i) in results" :key="i" class="game" @click="openTrace(i)">
          #{{ i + 1 }} {{ nameOf(g.homeId).split(' ')[0] }} {{ g.score[0] }} - {{ g.score[1] }} {{ nameOf(g.awayId).split(' ')[0] }}{{ g.overtimePeriods ? ' (OT)' : '' }}
        </button>
      </div>
    </CollapsibleSection>
  </template>

  <template v-if="trace">
    <section class="panel">
      <div class="row"><strong>Game #{{ traceIndex + 1 }}: {{ nameOf(trace.homeId) }} {{ trace.score[0] }}, {{ nameOf(trace.awayId) }} {{ trace.score[1] }}</strong></div>
      <div class="hint">Seed {{ trace.seed }} · {{ trace.weather.temperature }}°F {{ trace.weather.precipitation }} · wind {{ trace.weather.windMph }} mph · {{ trace.plays.length }} plays · {{ Math.round(trace.enjoyment.elapsedSeconds / 60) }} min elapsed · pregame home WP {{ (trace.pregameWp * 100).toFixed(0) }}%</div>
      <div class="hint">By period: {{ trace.periodScores[0].join(' ') }} / {{ trace.periodScores[1].join(' ') }}</div>
      <button class="btn small" @click="exportTrace">Export trace (JSON)</button>
    </section>
    <CollapsibleSection id="drives" title="Drives">
      <div class="scroll">
        <table>
          <thead><tr><th>Team</th><th>Per</th><th>Start</th><th>Plays</th><th>Yds</th><th>Result</th><th>Score</th></tr></thead>
          <tbody>
            <tr v-for="(d, i) in trace.drives" :key="i"><td>{{ d.team === 0 ? 'H' : 'A' }}</td><td>{{ d.period }}</td><td>{{ d.startBallOn }}</td><td>{{ d.plays }}</td><td>{{ d.yards }}</td><td>{{ d.result }}</td><td>{{ d.scoreAfter[0] }}-{{ d.scoreAfter[1] }}</td></tr>
          </tbody>
        </table>
      </div>
    </CollapsibleSection>
    <CollapsibleSection id="plays" title="Play-by-play">
      <ol class="plays">
        <li v-for="p in trace.plays" :key="p.index" :class="{ hl: p.highlight }">
          <span class="meta">P{{ p.period }} {{ clock(p.clock) }} {{ p.offense === 0 ? 'H' : 'A' }} {{ downText(p) }} @{{ p.ballOn }}</span>
          <span>{{ p.text }}<em v-if="p.highlight"> · {{ p.highlight.title ?? 'Highlight' }}</em><em v-if="p.injuries?.length"> · injury</em><em v-if="p.badCall"> · bad call</em></span>
          <span class="meta">{{ p.scoreAfter[0] }}-{{ p.scoreAfter[1] }} · WP {{ (p.wp * 100).toFixed(0) }}%</span>
        </li>
      </ol>
    </CollapsibleSection>
    <CollapsibleSection v-for="side in [0, 1]" :id="`box${side}`" :key="side" :title="`Box score: ${nameOf(side === 0 ? trace.homeId : trace.awayId)}`">
      <div class="scroll">
        <table>
          <thead><tr><th>Player</th><th v-for="[, l] in STAT_COLUMNS" :key="l">{{ l }}</th></tr></thead>
          <tbody>
            <tr v-for="r in boxFor(side === 0 ? trace.homeId : trace.awayId)" :key="r.id"><td class="name">{{ r.name }}</td><td v-for="[k] in STAT_COLUMNS" :key="k">{{ r.st[k] ?? '' }}</td></tr>
          </tbody>
        </table>
      </div>
    </CollapsibleSection>
    <CollapsibleSection id="injuries" :title="`Injuries (${trace.injuries.length}) and events`">
      <div v-for="(i, n) in trace.injuries" :key="n" class="row small"><span>{{ playerNames.get(i.playerId) }}</span><span>{{ i.catastrophic ? `catastrophic (${i.catastrophic === 'death' ? 'death' : 'permanent disability'})` : `${i.severity} · ${i.days} days${i.retirementRisk ? ` · retire risk ${Math.round(i.retirementRisk * 100)}%` : ''}${i.careerEnding ? ' · career-ending' : ''}` }}{{ i.continued ? ' · stayed in' : '' }}</span></div>
      <div v-for="(e, n) in trace.events" :key="`e${n}`" class="row small"><span>{{ e.kind }}</span><span>{{ e.detail }}</span></div>
      <div class="hint">Drama: {{ trace.enjoyment.drama.leadChanges }} lead changes · late-game performance {{ trace.diagnostics.lateGamePerformance }}</div>
    </CollapsibleSection>
  </template>
</template>

<style scoped>
.error { color: var(--bad); font-size: 12px; }
.title { margin: 0 0 4px; color: var(--accent); font-size: 14px; }
.hint { font-size: 11px; opacity: 0.75; margin: 2px 0 8px; }
.grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 12px; font-size: 12px; }
.grid label { display: grid; gap: 2px; }
.grid label.check { display: flex; align-items: center; gap: 6px; }
.grid label.wide { grid-column: 1 / -1; }
.inline { display: flex; gap: 6px; }
.num { width: 100%; background: var(--panel); color: var(--ink); border: 1px solid var(--panel-light); font: inherit; padding: 2px 6px; box-sizing: border-box; }
.chip { background: var(--panel); color: var(--ink); border: 1px solid var(--panel-light); font: inherit; font-size: 12px; padding: 2px 6px; color-scheme: dark; }
.actions { display: flex; gap: 8px; margin-top: 10px; }
.bar { height: 6px; background: var(--panel-light); margin-top: 8px; }
.bar > div { height: 100%; background: var(--accent); }
.row { display: flex; justify-content: space-between; gap: 12px; font-size: 12px; padding: 2px 0; }
.row.small { font-size: 11px; }
.scroll { overflow-x: auto; }
table { border-collapse: collapse; font-size: 11px; width: 100%; }
th, td { padding: 2px 6px; text-align: right; white-space: nowrap; border-bottom: 1px solid var(--panel-light); }
th:first-child, td:first-child { text-align: left; }
td.name { max-width: 120px; overflow: hidden; text-overflow: ellipsis; }
.dist { margin-bottom: 10px; }
.dist-title { font-size: 12px; color: var(--accent); margin-bottom: 2px; }
.dist-row { display: grid; grid-template-columns: 48px 1fr 48px; gap: 6px; align-items: center; font-size: 11px; }
.dist-bar { height: 8px; background: var(--panel); border: 1px solid var(--panel-light); }
.dist-bar > span { display: block; height: 100%; background: var(--chart-2); }
.dist-value { text-align: right; }
.games { display: grid; gap: 4px; max-height: 320px; overflow-y: auto; }
.game { background: none; border: 1px solid var(--panel-light); color: var(--ink); font: inherit; font-size: 12px; text-align: left; padding: 4px 6px; cursor: pointer; }
.plays { list-style: none; margin: 0; padding: 0; font-size: 11px; max-height: 480px; overflow-y: auto; }
.plays li { display: grid; gap: 1px; padding: 3px 0; border-bottom: 1px solid var(--panel-light); }
.plays li.hl { border-left: 3px solid var(--accent); padding-left: 4px; }
.meta { opacity: 0.7; }
tr.subset td:first-child { padding-left: 16px; opacity: 0.8; }
tr.total td { color: var(--accent); }
</style>
