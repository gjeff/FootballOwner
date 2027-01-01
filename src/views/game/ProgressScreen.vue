<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import MainScreen from '@/components/layout/MainScreen.vue'
import ProgressTrends from '@/components/progress/ProgressTrends.vue'
import SeasonsChart from '@/components/charts/SeasonsChart.vue'
import TrophyCase from '@/components/league/TrophyCase.vue'
import PlayerFace from '@/components/players/PlayerFace.vue'
import SortableTable, { type Column } from '@/components/ui/SortableTable.vue'
import { positionLabel } from '@/engine/league/positions'
import { teamColorsOf, teamFullName, teamShortName } from '@/engine/league/teamNames'
import { legacies, type Legacy } from '@/engine/players/legacy'
import { pctOf, placeOf, teamHistory, type TeamHistory, type WonLost } from '@/engine/season/teamHistory'
import { useGameStore } from '@/stores/game'
import { usePlayerCardStore } from '@/stores/playerCard'
import { teamWash } from '@/utils/teamWash'
import { ordinal } from '@/utils/format'

// History (Jeff, Dec 30; called Progress for a day, and in the code): how you're doing at the point of the game, on
// each thing the game asks of an owner. The team: its record, trophy case, seasons over time and
// greatest players. Then money, and popularity (ProgressTrends).

const router = useRouter()
const route = useRoute()
const store = useGameStore()
const card = usePlayerCardStore()
const g = computed(() => store.game)

const VIEWS = [{ id: 'team', label: 'Team' }, { id: 'finances', label: 'Finances' }, { id: 'popularity', label: 'Popularity' }] as const
/** Links can open it on one of them, and on one thing in it: ?view=popularity&show=league. */
const view = ref<(typeof VIEWS)[number]['id']>(VIEWS.find((v) => v.id === route.query.view)?.id ?? 'team')
const show = typeof route.query.show === 'string' ? route.query.show : undefined
const subtitle = computed(() => (view.value === 'team' ? teamFullName(team.value) : VIEWS.find((v) => v.id === view.value)!.label))

const teamId = ref(g.value.userFranchiseId)
const clubs = computed(() => [...g.value.franchises].sort((a, b) => Number(b.id === g.value.userFranchiseId) - Number(a.id === g.value.userFranchiseId) || teamFullName(a).localeCompare(teamFullName(b))))
const team = computed(() => g.value.franchises.find((f) => f.id === teamId.value)!)
const colors = computed(() => teamColorsOf(team.value))
const all = computed(() => g.value.franchises.map((f) => teamHistory(g.value, f)))
const h = computed(() => all.value.find((x) => x.teamId === teamId.value)!)
const mine = computed(() => teamId.value === g.value.userFranchiseId)

const record = (r: WonLost) => `${r.wins}-${r.losses}${r.ties ? `-${r.ties}` : ''}`
const pct = (r: WonLost) => (r.wins + r.losses + r.ties ? pctOf(r).toFixed(3).replace(/^0/, '') : '')
const games = (r: WonLost) => r.wins + r.losses + r.ties
const place = (of: (x: TeamHistory) => number) => `${ordinal(placeOf(all.value.map(of), of(h.value)))} of ${all.value.length}`
const span = computed(() => {
  const s = h.value.seasons
  return s.length ? (s.length === 1 ? `${s[0]!.year}` : `${s[0]!.year} to ${s.at(-1)!.year}, ${s.length} seasons`) : ''
})
const times = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

const by = ref<'pct' | 'rank'>('pct')

// ---- Greatest players ----

const FEW = 10
const MANY = 25
const more = ref(false)
const greatest = computed(() => legacies(g.value, teamId.value).filter((x) => x.score > 0).slice(0, MANY))
const listed = computed(() => (more.value ? greatest.value : greatest.value.slice(0, FEW)))
const looks = computed(() => new Map([...g.value.retired, ...g.value.players].flatMap((p) => ('look' in p && p.look ? [[p.id, p.look] as const] : []))))
const years = (x: Legacy) => (x.from === x.to ? `${x.from}` : `${x.from}-${x.to}`)
const HONORS: { of: (x: Legacy) => number; one: string; many: string }[] = [
  { of: (x) => x.honors.mvp, one: 'MVP', many: 'MVPs' },
  { of: (x) => x.honors.poy, one: 'Player of the Year', many: 'Player of the Year' },
  { of: (x) => x.honors.first, one: 'First-Team All-Pro', many: 'First-Team All-Pro' },
  { of: (x) => x.honors.second, one: 'Second-Team All-Pro', many: 'Second-Team All-Pro' },
  { of: (x) => x.honors.titles, one: 'Champion', many: 'Champion' },
]
const honors = (x: Legacy) => HONORS.flatMap((k) => (k.of(x) ? [k.of(x) === 1 ? k.one : `${k.of(x)}× ${k.many}`] : [])).join(' · ')

// ---- The other clubs ----

interface Row { id: string; name: string; h: TeamHistory }
const rows = computed<Row[]>(() => all.value.map((x) => ({ id: x.teamId, name: teamShortName(g.value, g.value.franchises.find((f) => f.id === x.teamId)!), h: x })))
const columns = computed<Column<Row>[]>(() => [
  { key: 'name', label: 'Team', initial: 'asc', value: (r) => r.name },
  { key: 'titles', label: 'Titles', initial: 'desc', numeric: true, value: (r) => r.h.championships.length },
  { key: 'pct', label: 'Pct', initial: 'desc', numeric: true, value: (r) => pctOf(r.h.regular), format: (r) => pct(r.h.regular) },
  { key: 'record', label: 'Record', initial: 'desc', numeric: true, value: (r) => r.h.regular.wins, format: (r) => record(r.h.regular) },
  ...(all.value.some((x) => x.appearances) ? [
    { key: 'post', label: 'Playoffs', initial: 'desc', numeric: true, value: (r) => r.h.appearances } as Column<Row>,
    { key: 'won', label: 'P. Record', initial: 'desc', numeric: true, value: (r) => r.h.post.wins, format: (r) => record(r.h.post) } as Column<Row>,
  ] : []),
  { key: 'diff', label: 'Pt Diff', initial: 'desc', numeric: true, value: (r) => r.h.pointsFor - r.h.pointsAgainst, format: (r) => signed(r.h.pointsFor - r.h.pointsAgainst) },
])
const signed = (n: number) => `${n > 0 ? '+' : ''}${n.toLocaleString('en-US')}`
function pick(id: string) {
  teamId.value = id
  more.value = false
  window.scrollTo({ top: 0 })
}
</script>

<template>
  <MainScreen title="History" :subtitle="subtitle">
    <div class="top">
      <button class="btn small" @click="router.back()">Back</button>
      <label v-if="view === 'team'">Team
        <select :value="teamId" class="chip" @change="pick(($event.target as HTMLSelectElement).value)">
          <option v-for="f in clubs" :key="f.id" :value="f.id">{{ teamFullName(f) }}</option>
        </select>
      </label>
    </div>

    <div class="views" role="tablist">
      <button v-for="v in VIEWS" :key="v.id" role="tab" class="chip" :class="{ active: view === v.id }" :aria-selected="view === v.id" @click="view = v.id">{{ v.label }}</button>
    </div>

    <ProgressTrends v-if="view !== 'team'" :key="view" :view="view" :show="show" />
    <section v-else-if="!h.seasons.length" class="panel"><p class="note">{{ mine ? 'Your' : 'Their' }} history starts when the first season is over.</p></section>
    <template v-else>
      <section class="panel">
        <h2>All-Time Record</h2>
        <p class="big">{{ record(h.regular) }} <span>{{ pct(h.regular) }}</span></p>
        <p class="note">{{ span }}. {{ ordinal(placeOf(all.map((x) => pctOf(x.regular)), pctOf(h.regular))) }} best of {{ all.length }} teams.</p>
        <ul class="facts">
          <li><span>Championships</span><span>{{ h.championships.length }} <small>{{ h.championships.length ? place((x) => x.championships.length) : '' }}</small></span></li>
          <li v-if="h.appearances"><span>Postseason</span><span>{{ times(h.appearances, 'trip') }}<template v-if="games(h.post)">, {{ record(h.post) }}</template></span></li>
          <li><span>Points for and against</span><span>{{ h.pointsFor.toLocaleString('en-US') }} - {{ h.pointsAgainst.toLocaleString('en-US') }}</span></li>
          <li v-if="h.best"><span>Best season</span><span>{{ h.best.year }}, {{ record(h.best) }}{{ h.best.champion ? ', champions' : '' }}</span></li>
        </ul>
      </section>

      <section class="panel">
        <h2>Trophy Case</h2>
        <TrophyCase :history="h" :colors="colors" />
      </section>

      <section class="panel">
        <div class="head">
          <h2>Season by Season</h2>
          <div class="tabs">
            <button class="chip" :class="{ active: by === 'pct' }" :aria-pressed="by === 'pct'" @click="by = 'pct'">Win %</button>
            <button class="chip" :class="{ active: by === 'rank' }" :aria-pressed="by === 'rank'" @click="by = 'rank'">League rank</button>
          </div>
        </div>
        <SeasonsChart :key="`${teamId}-${by}`" :seasons="h.seasons" :by="by" />
      </section>

      <section class="panel">
        <h2>Greatest Players</h2>
        <p class="note">What each man did for this team: his seasons against a typical starter at his position, the postseason, awards and titles.</p>
        <ol class="greats">
          <li v-for="(x, i) in listed" :key="x.id">
            <button @click="card.open(x.id, listed.map((y) => y.id))">
              <span class="n">{{ i + 1 }}</span>
              <span class="mug" :style="teamWash(colors)"><PlayerFace :player-id="x.id" :colors="colors" :look="looks.get(x.id)" /></span>
              <span class="who">
                <strong>{{ x.name }}</strong>
                <small>{{ positionLabel(g, x.position) }} · {{ years(x) }} · {{ times(x.games, 'game') }}</small>
                <small v-if="honors(x)" class="gold">{{ honors(x) }}</small>
              </span>
              <span class="score">{{ Math.round(x.score) }}</span>
            </button>
          </li>
        </ol>
        <button v-if="greatest.length > FEW" class="btn small" @click="more = !more">{{ more ? 'Show fewer' : `Show the top ${greatest.length}` }}</button>
      </section>

      <section class="panel">
        <h2>Against the League</h2>
        <SortableTable :columns="columns" :rows="rows" :row-key="(r) => r.id" :highlight="(r) => r.id === teamId" default-sort="pct" selectable plain-highlight @select="(r) => pick(r.id)" />
        <p class="note">All-time numbers. Tap a team to see its history.</p>
      </section>
    </template>
  </MainScreen>
</template>

<style scoped>
.top, .head { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
.top label { display: flex; align-items: center; gap: 6px; font-size: 13px; min-width: 0; }
.top select { max-width: 220px; }
.head { margin-bottom: 8px; }
.views { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin: 10px 0; }
.views .chip { padding: 9px 4px; font-size: 13px; }
.tabs { display: flex; gap: 6px; }
.chip { background: var(--panel); color: var(--ink); border: 1px solid var(--panel-light); padding: 6px 10px; font: inherit; font-size: 12px; cursor: pointer; }
.chip.active { color: var(--accent); border-color: var(--accent); }
.big { margin: 0; font-size: 26px; font-weight: bold; color: var(--accent); font-variant-numeric: tabular-nums; }
.big span { font-size: 16px; color: var(--ink); }
.note { margin: 4px 0; font-size: 12px; opacity: 0.8; line-height: 1.4; }
.facts { list-style: none; margin: 8px 0 0; padding: 0; font-size: 13px; }
.facts li { display: flex; justify-content: space-between; gap: 12px; padding: 5px 0; border-top: 1px solid var(--panel-light); }
.facts li span:last-child { text-align: right; }
.facts small { opacity: 0.75; }
.greats { list-style: none; margin: 6px 0; padding: 0; }
.greats li + li { border-top: 1px solid var(--panel-light); }
.greats button { display: flex; align-items: center; gap: 10px; width: 100%; padding: 6px 0; background: none; border: 0; color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
.n { flex: none; width: 20px; text-align: right; opacity: 0.8; font-size: 13px; }
.mug { flex: none; width: 42px; background: radial-gradient(ellipse 120% 110% at 0% 0%, var(--wash-a), var(--wash-b) 40%, var(--wash-c) 75%, transparent); }
.who { flex: 1; min-width: 0; display: grid; gap: 2px; line-height: 1.3; }
.who small { font-size: 12px; opacity: 0.8; }
.who .gold { color: var(--accent); opacity: 1; }
.score { flex: none; font-weight: bold; color: var(--accent); font-variant-numeric: tabular-nums; }
</style>
