<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import ManagementFrame from '@/views/game/ManagementFrame.vue'
import PlayoffPicture from '@/components/league/PlayoffPicture.vue'
import SortableTable, { type Column } from '@/components/ui/SortableTable.vue'
import { useGameStore } from '@/stores/game'
import { playoffPicture } from '@/engine/season/bracketView'
import {
  defaultStandingsYear, standingsGroups, standingsRows, standingsViews, standingsYears,
  type StandingsRow, type StandingsView,
} from '@/engine/season/standingsView'

// League Standings (Jeff, Dec 12), in the nav cycle in every phase. Opens on the current season
// once it is past the Preseason, otherwise the last completed season; a drop-down picks earlier
// years. Division (default), Conference or League groupings, like nfl.com, as the selected season
// was aligned; every column sorts. Tables open in competitive order (Schedule Generation §12) and
// teams carry their status marker (§17).

const store = useGameStore()
const g = computed(() => store.game)

const years = computed(() => standingsYears(g.value))
const year = ref(defaultStandingsYear(g.value))
// Follow the default when the season moves on while the screen is open (e.g. a new year begins).
watch(() => defaultStandingsYear(g.value), (y) => (year.value = y))

const views = computed(() => standingsViews(g.value, year.value))
const VIEW_LABELS: Record<StandingsView, string> = { division: 'Division', conference: 'Conference', league: 'League' }
const view = ref<StandingsView>(views.value[0]!)
watch(views, (v) => { if (!v.includes(view.value)) view.value = v[0]! })

// The playoffs beside the tables, in a season that has them (Jeff, Dec 29).
const picture = computed(() => playoffPicture(g.value, year.value))
const wantPlayoffs = ref(false)
const playoffs = computed(() => (wantPlayoffs.value ? picture.value : null))

const inProgress = computed(() => year.value === g.value.clock.leagueYear && !g.value.franchises.some((f) => f.seasons.some((r) => r.year === year.value)))
const rows = computed(() => standingsRows(g.value, year.value))
const groups = computed(() => standingsGroups(g.value, rows.value, view.value, year.value))
const anyChampion = computed(() => rows.value.some((r) => r.champion))
const noGames = computed(() => rows.value.every((r) => r.wins + r.losses + r.ties === 0))

const formatPct = (v: number | null) => (v === null ? '—' : v >= 1 ? '1.000' : v.toFixed(3).replace(/^0/, ''))

// Status markers (§17): the most significant one shown, nfl.com style ("z-Canton Bulldogs").
const MARK_LEGEND: Record<string, string> = {
  z: 'clinched top seed', y: 'clinched division', x: 'clinched playoff berth', c: 'clinched championship game', e: 'eliminated',
}
const mark = (r: StandingsRow) => r.marks[0]
const marksShown = computed(() => Object.keys(MARK_LEGEND).filter((m) => rows.value.some((r) => mark(r) === m)))
const signed = (v: number) => (v > 0 ? `+${v}` : String(v))

const ALL_COLUMNS: Column<StandingsRow>[] = [
  { key: 'name', label: 'Team', initial: 'asc', value: (r) => r.name, format: (r) => `${mark(r) ? `${mark(r)}-` : ''}${r.name}${r.champion ? ' *' : ''}` },
  { key: 'wins', label: 'W', initial: 'desc', numeric: true, value: (r) => r.wins },
  { key: 'losses', label: 'L', initial: 'asc', numeric: true, value: (r) => r.losses },
  { key: 'ties', label: 'T', initial: 'desc', numeric: true, value: (r) => r.ties },
  // A team yet to play sorts as an even record, as the standings rank it (§12).
  { key: 'pct', label: 'Pct', initial: 'desc', numeric: true, value: (r) => r.pct ?? 0.5, format: (r) => formatPct(r.pct) },
  { key: 'pointsFor', label: 'PF', initial: 'desc', numeric: true, value: (r) => r.pointsFor },
  { key: 'pointsAgainst', label: 'PA', initial: 'asc', numeric: true, value: (r) => r.pointsAgainst },
  {
    key: 'net', label: 'Net', initial: 'desc', numeric: true, value: (r) => r.net, format: (r) => signed(r.net),
    cellClass: (r) => (r.net > 0 ? 'good' : r.net < 0 ? 'bad' : ''),
  },
]
// T only when the season has a tie (common in 1890, rare later).
const hasTies = computed(() => rows.value.some((r) => r.ties))
const columns = computed(() => (hasTies.value ? ALL_COLUMNS : ALL_COLUMNS.filter((c) => c.key !== 'ties')))
</script>

<template>
  <ManagementFrame screen="league-standings">
    <div class="standings">
      <section class="panel controls">
        <div class="group">
          <span class="label">Season</span>
          <select v-model.number="year" class="chip" aria-label="Season">
            <option v-if="!years.length" :value="year">{{ year }}</option>
            <option v-for="y in years" :key="y" :value="y">{{ y }}</option>
          </select>
          <span v-if="inProgress" class="note">{{ noGames ? 'not started' : g.clock.phase === 'EndOfLeagueYear' ? 'final' : 'in progress' }}</span>
        </div>
        <div v-if="views.length > 1 || picture" class="group">
          <span class="label">View</span>
          <button v-for="v in views" :key="v" class="chip" :class="{ active: !playoffs && v === view }" @click="view = v; wantPlayoffs = false">{{ VIEW_LABELS[v] }}</button>
          <button v-if="picture" class="chip" :class="{ active: playoffs }" @click="wantPlayoffs = true">{{ picture.pools.length ? 'Playoffs' : 'Championship' }}</button>
        </div>
      </section>

      <PlayoffPicture v-if="playoffs" :picture="playoffs" :rows="rows" />
      <template v-for="(grp, i) in playoffs ? [] : groups" :key="`${view}-${year}-${grp.id}`">
        <h2 v-if="grp.conference && grp.conference !== groups[i - 1]?.conference" class="conference">{{ grp.conference }}</h2>
        <section class="panel">
          <h3 class="group-name">{{ grp.name }}</h3>
          <!-- Each table starts in standings order (§12: Pct, head-to-head, Net and PF per game, a draw); sorting by Pct keeps it for ties. -->
          <SortableTable :columns="columns" :rows="grp.rows" :row-key="(r) => r.id" :highlight="(r) => r.id === g.userFranchiseId" default-sort="pct" />
        </section>
      </template>

      <p v-if="!rows.length" class="note">No standings for {{ year }}.</p>
      <p v-else-if="!playoffs" class="note">
        <template v-if="hasTies">Ties count as half a win in Pct. </template>Tap a column to sort.<template v-if="anyChampion"> * League champion.</template>
        <template v-for="m in marksShown" :key="m"> {{ m }} = {{ MARK_LEGEND[m] }}.</template>
      </p>
    </div>
  </ManagementFrame>
</template>

<style scoped>
.standings { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; }
/* Tables wider than the screen scroll inside their panel (screen convention). */
.standings > .panel { min-width: 0; }
.controls { display: grid; gap: 6px; }
.group { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.label { font-size: 11px; opacity: 0.7; min-width: 46px; text-transform: uppercase; }
.chip { background: none; border: 1px solid var(--panel-light); color: var(--ink); font: inherit; font-size: 12px; padding: 2px 8px; cursor: pointer; }
.chip.active { color: var(--accent); border-color: var(--accent); }
/* The open list is drawn by the browser: give it the dark theme so the text shows. */
select.chip { background: var(--panel); color-scheme: dark; }
select.chip option { background: var(--panel); color: var(--ink); }
.conference { margin: 4px 0 -4px; font-size: 14px; color: var(--accent); text-transform: uppercase; letter-spacing: 1px; }
.group-name { margin: 0 0 4px; font-size: 13px; }
.note { margin: 0; opacity: 0.8; font-size: 12px; }
</style>
