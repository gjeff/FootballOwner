<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import ManagementFrame from '@/views/game/ManagementFrame.vue'
import SortableTable, { type Column } from '@/components/ui/SortableTable.vue'
import PlayerFace from '@/components/players/PlayerFace.vue'
import { useGameStore } from '@/stores/game'
import { usePlayerCardStore } from '@/stores/playerCard'
import { teamColorsOf } from '@/engine/league/teamNames'
import { positionLabel } from '@/engine/league/positions'
import {
  hasPostseason, leaderYears, playerLeaderRows, teamLeaderRows,
  type PlayerLeaderRow, type SeasonPart, type TeamLeaderRow,
} from '@/engine/season/leadersView'
import type { StatKey } from '@/engine/sim/types'

// League Leaders (Jeff, Dec 15): player stats by category and team offense/defense, for any
// season, regular season or postseason, every column sortable. Only the common stats. A rate
// (completion %, yards per carry...) ranks only players with a real share of the work: at least
// QUALIFY of the category leader's volume. Tapping an active player opens his card, and the card
// steps through the table in its current order.

const QUALIFY = 0.3
const LIMIT = 50

const store = useGameStore()
const card = usePlayerCardStore()
const g = computed(() => store.game)

const years = computed(() => leaderYears(g.value))
const year = ref(years.value[0] ?? g.value.clock.leagueYear)
watch(() => years.value[0], (y) => { if (y !== undefined) year.value = y })
const part = ref<SeasonPart>('regular')
const postAvailable = computed(() => hasPostseason(g.value, year.value))
watch(postAvailable, (ok) => { if (!ok) part.value = 'regular' })

const section = ref<'players' | 'teams'>('players')

// ---- Players ----

const v = (r: PlayerLeaderRow, k: StatKey) => r.line[k] ?? 0
const ratio = (a: number, b: number) => (b ? a / b : 0)
const one = (x: number) => x.toFixed(1)
const pct = (x: number) => `${(x * 100).toFixed(1)}`

/** NFL passer rating (each part capped 0–2.375). */
function rating(r: PlayerLeaderRow) {
  const att = v(r, 'passAtt')
  if (!att) return 0
  const c = (x: number) => Math.max(0, Math.min(2.375, x))
  const a = c((v(r, 'passComp') / att - 0.3) * 5)
  const b = c((v(r, 'passYds') / att - 3) * 0.25)
  const t = c((v(r, 'passTd') / att) * 20)
  const i = c(2.375 - (v(r, 'passInt') / att) * 25)
  return ((a + b + t + i) / 6) * 100
}

const num = (key: string, label: string, value: (r: PlayerLeaderRow) => number, format?: (r: PlayerLeaderRow) => string, initial: 'asc' | 'desc' = 'desc'): Column<PlayerLeaderRow> =>
  ({ key, label, initial, numeric: true, value, ...(format ? { format } : {}) })
const stat = (k: StatKey, label: string) => num(k, label, (r) => v(r, k))

interface Category {
  id: string
  label: string
  /** How much of the work he did: the measure qualifying him for the rate columns. */
  volume: (r: PlayerLeaderRow) => number
  sort: string
  columns: Column<PlayerLeaderRow>[]
}

const CATEGORIES: Category[] = [
  {
    id: 'passing', label: 'Passing', volume: (r) => v(r, 'passAtt'), sort: 'passYds',
    columns: [
      stat('passComp', 'Cmp'), stat('passAtt', 'Att'),
      num('cmpPct', 'Pct', (r) => ratio(v(r, 'passComp'), v(r, 'passAtt')), (r) => pct(ratio(v(r, 'passComp'), v(r, 'passAtt')))),
      stat('passYds', 'Yds'),
      num('ypa', 'Y/A', (r) => ratio(v(r, 'passYds'), v(r, 'passAtt')), (r) => one(ratio(v(r, 'passYds'), v(r, 'passAtt')))),
      stat('passTd', 'TD'), num('passInt', 'Int', (r) => v(r, 'passInt'), undefined, 'asc'),
      num('rating', 'Rate', rating, (r) => one(rating(r))),
    ],
  },
  {
    id: 'rushing', label: 'Rushing', volume: (r) => v(r, 'rushAtt'), sort: 'rushYds',
    columns: [
      stat('rushAtt', 'Att'), stat('rushYds', 'Yds'),
      num('ypc', 'Avg', (r) => ratio(v(r, 'rushYds'), v(r, 'rushAtt')), (r) => one(ratio(v(r, 'rushYds'), v(r, 'rushAtt')))),
      stat('rushTd', 'TD'), stat('rushLong', 'Lng'), num('fumbles', 'Fum', (r) => v(r, 'fumbles'), undefined, 'asc'),
    ],
  },
  {
    id: 'receiving', label: 'Receiving', volume: (r) => v(r, 'rec'), sort: 'recYds',
    columns: [
      stat('rec', 'Rec'), stat('recYds', 'Yds'),
      num('ypr', 'Avg', (r) => ratio(v(r, 'recYds'), v(r, 'rec')), (r) => one(ratio(v(r, 'recYds'), v(r, 'rec')))),
      stat('recTd', 'TD'), stat('recLong', 'Lng'),
    ],
  },
  {
    id: 'defense', label: 'Defense', volume: (r) => v(r, 'tackles') + v(r, 'sacks') + v(r, 'int') + v(r, 'passesDefended'), sort: 'tackles',
    columns: [
      stat('tackles', 'Tkl'), num('sacks', 'Sck', (r) => v(r, 'sacks'), (r) => (v(r, 'sacks') % 1 ? one(v(r, 'sacks')) : String(v(r, 'sacks')))),
      stat('int', 'Int'), stat('passesDefended', 'PD'), stat('forcedFumbles', 'FF'), stat('fumbleRec', 'FR'),
      num('defTd', 'TD', (r) => v(r, 'intTd') + v(r, 'fumbleRecTd')),
    ],
  },
  {
    id: 'kicking', label: 'Kicking', volume: (r) => v(r, 'fga') + v(r, 'convKickAtt'), sort: 'fgm',
    columns: [
      stat('fgm', 'FGM'), stat('fga', 'FGA'),
      num('fgPct', 'Pct', (r) => ratio(v(r, 'fgm'), v(r, 'fga')), (r) => (v(r, 'fga') ? pct(ratio(v(r, 'fgm'), v(r, 'fga'))) : '—')),
      stat('fgLong', 'Lng'), stat('convKickMade', 'XPM'), stat('convKickAtt', 'XPA'),
    ],
  },
  {
    id: 'punting', label: 'Punting', volume: (r) => v(r, 'punts'), sort: 'grossAvg',
    columns: [
      stat('punts', 'Punts'),
      num('grossAvg', 'Avg', (r) => ratio(v(r, 'puntGross'), v(r, 'punts')), (r) => one(ratio(v(r, 'puntGross'), v(r, 'punts')))),
      num('netAvg', 'Net', (r) => ratio(v(r, 'puntNet'), v(r, 'punts')), (r) => one(ratio(v(r, 'puntNet'), v(r, 'punts')))),
      stat('puntLong', 'Lng'), stat('puntsInside20', 'In20'),
    ],
  },
  {
    id: 'returns', label: 'Returns', volume: (r) => v(r, 'kr') + v(r, 'pr'), sort: 'retYds',
    columns: [
      stat('kr', 'KR'),
      num('krAvg', 'KR Avg', (r) => ratio(v(r, 'krYds'), v(r, 'kr')), (r) => (v(r, 'kr') ? one(ratio(v(r, 'krYds'), v(r, 'kr'))) : '—')),
      stat('pr', 'PR'),
      num('prAvg', 'PR Avg', (r) => ratio(v(r, 'prYds'), v(r, 'pr')), (r) => (v(r, 'pr') ? one(ratio(v(r, 'prYds'), v(r, 'pr'))) : '—')),
      num('retYds', 'Yds', (r) => v(r, 'krYds') + v(r, 'prYds')),
      num('retTd', 'TD', (r) => v(r, 'krTd') + v(r, 'prTd')),
    ],
  },
]

const players = computed(() => playerLeaderRows(g.value, year.value, part.value))
/** Each category's qualified players, the busiest first, at most LIMIT. */
const byCategory = computed(() =>
  CATEGORIES.map((c) => {
    const top = Math.max(0, ...players.value.map(c.volume))
    const rows = top > 0 ? players.value.filter((r) => c.volume(r) >= Math.max(1, top * QUALIFY)) : []
    return { ...c, rows: rows.sort((a, b) => c.volume(b) - c.volume(a)).slice(0, LIMIT) }
  }).filter((c) => c.rows.length),
)
const category = ref('passing')
watch(byCategory, (cs) => { if (!cs.some((c) => c.id === category.value)) category.value = cs[0]?.id ?? 'passing' }, { immediate: true })
const shown = computed(() => byCategory.value.find((c) => c.id === category.value) ?? null)

const playerColumn: Column<PlayerLeaderRow> = { key: 'name', label: 'Player', initial: 'asc', value: (r) => r.name }
const playerColumns = computed(() => (shown.value ? [playerColumn, ...shown.value.columns] : []))

const teams = computed(() => new Map([...g.value.franchises, ...g.value.foldedFranchises].map((f) => [f.id, f])))
const colorsOf = (teamId: string) => {
  const f = teams.value.get(teamId)
  return f ? teamColorsOf(f) : { primary: '#6b7280', accent: '#d1d5db' }
}
/**
 * Light on the face (Jeff, Dec 15): as if from a lamp up and to the left, in a lit (lighter)
 * shade of his team's color, so a dark-haired face shows against the black. A near-black main
 * color lights with the accent instead.
 */
const LIGHT_MIX = 0.45
const washOf = (teamId: string) => {
  const c = colorsOf(teamId)
  const rgb = (hex: string) => {
    const n = parseInt(hex.slice(1), 16)
    return [n >> 16, (n >> 8) & 255, n & 255] as const
  }
  const [r0, g0, b0] = rgb(c.primary)
  const base = 0.299 * r0 + 0.587 * g0 + 0.114 * b0 < 40 ? rgb(c.accent) : [r0, g0, b0]
  const lit = '#' + base.map((x) => Math.round(x + (255 - x) * LIGHT_MIX).toString(16).padStart(2, '0')).join('')
  return { '--wash-a': `${lit}cc`, '--wash-b': `${lit}80`, '--wash-c': `${lit}2e` }
}
function openPlayer(r: PlayerLeaderRow, inOrder: PlayerLeaderRow[]) {
  if (!r.active) return
  card.open(r.id, inOrder.filter((x) => x.active).map((x) => x.id))
}

// ---- Teams ----

const side = ref<'offense' | 'defense'>('offense')
const teamRows = computed(() => teamLeaderRows(g.value, year.value, part.value))
const per = (r: TeamLeaderRow, x: number) => ratio(x, r.games)
const tnum = (key: string, label: string, value: (r: TeamLeaderRow) => number, format: ((r: TeamLeaderRow) => string) | null, initial: 'asc' | 'desc'): Column<TeamLeaderRow> =>
  ({ key, label, initial, numeric: true, value, ...(format ? { format } : {}) })
const perGame = (key: string, label: string, x: (r: TeamLeaderRow) => number, initial: 'asc' | 'desc') => tnum(key, label, (r) => per(r, x(r)), (r) => one(per(r, x(r))), initial)

const teamColumns = computed<Column<TeamLeaderRow>[]>(() => {
  const name: Column<TeamLeaderRow> = { key: 'name', label: 'Team', initial: 'asc', value: (r) => r.name }
  const games = tnum('games', 'G', (r) => r.games, null, 'desc')
  if (side.value === 'offense') {
    const firstDowns = teamRows.value?.some((r) => r.totals.firstDowns !== undefined)
    return [
      name, games,
      perGame('ptsPg', 'Pts/G', (r) => r.totals.pointsFor, 'desc'),
      perGame('ydsPg', 'Yds/G', (r) => r.totals.passYds + r.totals.rushYds, 'desc'),
      perGame('passPg', 'Pass/G', (r) => r.totals.passYds, 'desc'),
      perGame('rushPg', 'Rush/G', (r) => r.totals.rushYds, 'desc'),
      tnum('ypc', 'Y/Car', (r) => ratio(r.totals.rushYds, r.totals.rushAtt), (r) => one(ratio(r.totals.rushYds, r.totals.rushAtt)), 'desc'),
      ...(firstDowns ? [perGame('fdPg', '1D/G', (r) => r.totals.firstDowns ?? 0, 'desc')] : []),
      tnum('giveaways', 'TO', (r) => r.totals.giveaways, null, 'asc'),
    ]
  }
  return [
    name, games,
    perGame('ptsAllowedPg', 'Pts/G', (r) => r.totals.pointsAgainst, 'asc'),
    perGame('ydsAllowedPg', 'Yds/G', (r) => r.totals.passYdsAllowed + r.totals.rushYdsAllowed, 'asc'),
    perGame('passAllowedPg', 'Pass/G', (r) => r.totals.passYdsAllowed, 'asc'),
    perGame('rushAllowedPg', 'Rush/G', (r) => r.totals.rushYdsAllowed, 'asc'),
    tnum('takeaways', 'Take', (r) => r.totals.takeaways, null, 'desc'),
    tnum('toDiff', '+/-', (r) => r.totals.takeaways - r.totals.giveaways, (r) => {
      const d = r.totals.takeaways - r.totals.giveaways
      return d > 0 ? `+${d}` : String(d)
    }, 'desc'),
  ]
})
const teamSort = computed(() => (side.value === 'offense' ? 'ptsPg' : 'ptsAllowedPg'))
</script>

<template>
  <ManagementFrame screen="league-leaders">
    <div class="leaders">
      <section class="panel controls">
        <div class="group">
          <span class="label">Season</span>
          <select v-model.number="year" class="chip" aria-label="Season">
            <option v-if="!years.length" :value="year">{{ year }}</option>
            <option v-for="y in years" :key="y" :value="y">{{ y }}</option>
          </select>
          <button class="chip" :class="{ active: part === 'regular' }" @click="part = 'regular'">Regular Season</button>
          <button v-if="postAvailable" class="chip" :class="{ active: part === 'post' }" @click="part = 'post'">Postseason</button>
        </div>
        <div class="group">
          <span class="label">Show</span>
          <button class="chip" :class="{ active: section === 'players' }" @click="section = 'players'">Player Stats</button>
          <button class="chip" :class="{ active: section === 'teams' }" @click="section = 'teams'">Team Stats</button>
        </div>
        <div v-if="section === 'players' && byCategory.length" class="group">
          <span class="label">Stats</span>
          <button v-for="c in byCategory" :key="c.id" class="chip" :class="{ active: c.id === category }" @click="category = c.id">{{ c.label }}</button>
        </div>
        <div v-if="section === 'teams'" class="group">
          <span class="label">Side</span>
          <button class="chip" :class="{ active: side === 'offense' }" @click="side = 'offense'">Offense</button>
          <button class="chip" :class="{ active: side === 'defense' }" @click="side = 'defense'">Defense</button>
        </div>
      </section>

      <template v-if="section === 'players'">
        <section v-if="shown" class="panel">
          <SortableTable
            :key="`${year}-${part}-${shown.id}`"
            :columns="playerColumns"
            :rows="shown.rows"
            :row-key="(r) => r.id"
            :highlight="(r) => r.teamId === g.userFranchiseId"
            plain-highlight
            :default-sort="shown.sort"
            selectable
            @select="openPlayer"
          >
            <template #cell-name="{ row }">
              <span class="who" :style="washOf(row.teamId)">
                <span class="face"><PlayerFace v-if="row.active" :player-id="row.id" :colors="colorsOf(row.teamId)" /></span>
                <span class="text">
                  <span class="name">{{ row.name }}</span>
                  <span class="sub">{{ row.position ? positionLabel(g, row.position as never) : '' }} · {{ row.team || '—' }}</span>
                </span>
              </span>
            </template>
          </SortableTable>
        </section>
        <p v-else class="note">No player stats for {{ year }} yet.</p>
        <p v-if="shown" class="note">
          Players with at least {{ Math.round(QUALIFY * 100) }}% of the category leader's workload, top {{ LIMIT }}. Your players are highlighted. Tap a column to sort, a player for his card.
        </p>
      </template>

      <template v-else>
        <section v-if="teamRows?.length" class="panel">
          <SortableTable
            :key="`${year}-${part}-${side}`"
            :columns="teamColumns"
            :rows="teamRows"
            :row-key="(r) => r.id"
            :highlight="(r) => r.id === g.userFranchiseId"
            plain-highlight
            :default-sort="teamSort"
          />
        </section>
        <p v-else-if="teamRows === null" class="note">Team postseason stats aren't kept for past seasons.</p>
        <p v-else class="note">No team stats for {{ year }} yet.</p>
        <p v-if="teamRows?.length" class="note">Per-game figures. Your team is highlighted. Tap a column to sort.</p>
      </template>
    </div>
  </ManagementFrame>
</template>

<style scoped>
.leaders { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; }
.leaders > .panel { min-width: 0; }
.controls { display: grid; gap: 6px; }
.group { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.label { font-size: 11px; opacity: 0.7; min-width: 46px; text-transform: uppercase; }
.chip { background: none; border: 1px solid var(--panel-light); color: var(--ink); font: inherit; font-size: 12px; padding: 2px 8px; cursor: pointer; }
.chip.active { color: var(--accent); border-color: var(--accent); }
select.chip { background: var(--panel); color-scheme: dark; }
select.chip option { background: var(--panel); color: var(--ink); }
.who { position: relative; display: inline-flex; align-items: center; gap: 6px; text-align: left; vertical-align: middle; }
/*
 * The light (Jeff, Dec 15): from a source just beyond the top-left corner, falling across the face
 * and fading out about a quarter of the way through the name. The edges are feathered so it never
 * ends in a hard line. The box runs from just left of the face to a quarter of the name: 25% of
 * the face-and-name width plus 27px.
 */
.who::before {
  content: '';
  position: absolute;
  left: -6px;
  top: -8px;
  width: calc(25% + 27px);
  height: calc(100% + 12px);
  background: radial-gradient(ellipse 125% 130% at -5% -10%, var(--wash-a) 0%, var(--wash-b) 35%, var(--wash-c) 65%, transparent 100%);
  -webkit-mask-image: linear-gradient(to right, transparent 0, #000 8%, #000 55%, transparent 100%), linear-gradient(to bottom, transparent 0, #000 12%, #000 70%, transparent 100%);
  -webkit-mask-composite: source-in;
  mask-image: linear-gradient(to right, transparent 0, #000 8%, #000 55%, transparent 100%), linear-gradient(to bottom, transparent 0, #000 12%, #000 70%, transparent 100%);
  mask-composite: intersect;
  pointer-events: none;
}
.face, .text { position: relative; }
.face { width: 22px; flex: none; }
.text { display: grid; line-height: 1.15; }
.name { white-space: nowrap; }
.sub { font-size: 10px; opacity: 0.7; font-weight: normal; }
.note { margin: 0; opacity: 0.8; font-size: 12px; }
</style>
