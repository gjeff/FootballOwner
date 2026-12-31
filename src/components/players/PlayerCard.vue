<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import SortableTable, { type Column } from '@/components/ui/SortableTable.vue'
import { useGameStore } from '@/stores/game'
import { usePlayerCardStore } from '@/stores/playerCard'
import {
  cardHeader, cardReports, careerRows, formatStat, formerPerson, gameLog, latestStatsYear, seasonLine, statColumnsFor, statGroupsFor, sumLines,
  type CareerRow, type GameLogRow, type StatColumn,
} from '@/engine/players/card'
import { currentInjury } from '@/engine/players/injuries'
import { EVALUATOR_COLORS, EVALUATOR_LABELS, playerRow } from '@/engine/scouting/rosterView'
import { evaluatorsOf } from '@/engine/scouting/perception'
import type { Evaluator } from '@/types/scouting'
import FormerPersonCard from './FormerPersonCard.vue'
import HonorsList from './HonorsList.vue'
import PlayerFace from './PlayerFace.vue'
import EditPlayerDialog from './EditPlayerDialog.vue'
import { acquisitionOf } from '@/engine/players/acquisition'
import ValueDot from './ValueDot.vue'
import { formatDate, formatSalary } from '@/utils/format'
import { teamColorsOf, teamFullName } from '@/engine/league/teamNames'
import { useDealsStore } from '@/stores/deals'
import { isFront } from '@/utils/layers'
import type { StatLine } from '@/engine/sim/types'

// The Player Card (Jeff, Dec 12), roughly after the sleeper.app card: who he is fixed on top,
// then Summary (latest season, career, the staff's reports), Game Log and Contract. Global, so
// any screen can open it with usePlayerCardStore().open(id).

const game = useGameStore()
const card = usePlayerCardStore()

type Tab = 'summary' | 'log' | 'contract'
const TABS: { id: Tab; label: string }[] = [
  { id: 'summary', label: 'Summary' },
  { id: 'log', label: 'Game Log' },
  { id: 'contract', label: 'Contract' },
]
const tab = ref<Tab>('summary')
// A fresh card opens on Summary; swiping to the next player keeps the tab he was on.
watch(() => card.playerId, (id, old) => {
  if (!old) tab.value = 'summary'
})

const s = computed(() => game.state)
const player = computed(() => (s.value && card.playerId ? (s.value.players.find((p) => p.id === card.playerId) ?? null) : null))
/** He has left the game: his own, shorter card (Jeff, Dec 30). */
const former = computed(() => (s.value && card.playerId && !player.value ? formerPerson(s.value, card.playerId) : null))
const header = computed(() => (s.value && player.value ? cardHeader(s.value, player.value) : null))

// The face wears his team's colors; a free agent a plain gray jersey.
const faceColors = computed(() => {
  const f = player.value?.teamId ? s.value?.franchises.find((x) => x.id === player.value!.teamId) : undefined
  return f ? teamColorsOf(f) : { primary: '#6b7280', accent: '#d1d5db' }
})

// The skill chart (the roster screen's bars, larger), as one of the owner's evaluators sees him.
const evaluators = computed<Evaluator[]>(() => (s.value ? evaluatorsOf(s.value, s.value.userFranchiseId) : []))
const viewer = ref<Evaluator>('coach')
const shownViewer = computed<Evaluator>(() => (evaluators.value.includes(viewer.value) ? viewer.value : (evaluators.value[0] ?? 'scout')))
const skills = computed(() => (s.value && player.value ? playerRow(s.value, s.value.userFranchiseId, player.value, shownViewer.value) : null))
const SKILL_BARS: { key: 'pass' | 'run' | 'character' | 'durability' | 'fame'; label: string; color: string }[] = [
  { key: 'pass', label: 'Pass', color: '#3b82f6' },
  { key: 'run', label: 'Run', color: '#f59e0b' },
  { key: 'character', label: 'Character', color: '#10b981' },
  { key: 'durability', label: 'Durability', color: '#ef4444' },
  { key: 'fame', label: 'Fame', color: '#a78bfa' },
]

const career = computed(() => (s.value && player.value ? careerRows(s.value, player.value.id) : []))
const latestYear = computed(() => (s.value ? latestStatsYear(s.value) : null))
const latest = computed(() => (s.value && player.value && latestYear.value !== null ? (seasonLine(s.value, player.value.id, latestYear.value)?.regular ?? {}) : null))
const log = computed(() => (s.value && player.value ? gameLog(s.value, player.value) : null))
const reports = computed(() => (s.value && player.value ? cardReports(s.value, player.value) : []))
const contract = computed(() => {
  const c = player.value?.contract
  const year = s.value?.clock.leagueYear ?? 0
  return c && player.value?.teamId ? { ...c, left: Math.max(0, c.endYear - year), expired: c.endYear < year } : null
})
const mine = computed(() => !!player.value && player.value.teamId === s.value?.userFranchiseId)
const deals = useDealsStore()
/** Results show in the deals dialog, over the card (Jeff, Dec 28). */
function request(kind: 'trade' | 'extend' | 'acquire') {
  const id = player.value?.id
  if (!id) return
  if (kind === 'acquire') deals.acquiring(id)
  else if (kind === 'trade') deals.tradeOffers(id)
  else deals.extension(id)
}
const acquired = computed(() => (s.value && player.value ? acquisitionOf(s.value, player.value) : { current: null, earlier: [] }))
const injury = computed(() => (s.value && player.value ? currentInjury(s.value, player.value.id) : null))
const editing = ref(false)
watch(() => card.playerId, () => (editing.value = false))
const heldBy = computed(() => {
  const id = player.value?.reservedBy
  const f = id ? s.value?.franchises.find((x) => x.id === id) : undefined
  return f ? teamFullName(f) : null
})

// One set of columns for the whole card, from every line he has, so the tables line up.
const columns = computed<StatColumn[]>(() => {
  if (!player.value) return []
  const lines = [...career.value.map((r) => r.line), ...(latest.value ? [latest.value] : []), ...(log.value?.rows.flatMap((r) => (r.line ? [r.line] : [])) ?? [])]
  return statColumnsFor(statGroupsFor(player.value, lines), lines)
})
const groupOf = (key: string) => key.split('.')[0]!
const groupLabels = computed(() => {
  const out: { label: string; span: number }[] = []
  for (const c of columns.value) {
    const g = c.key.includes('.') ? groupOf(c.key) : ''
    const label = g ? g[0]!.toUpperCase() + g.slice(1) : ''
    if (out.at(-1)?.label === label) out.at(-1)!.span++
    else out.push({ label, span: 1 })
  }
  return out
})

const statCols = <R,>(line: (r: R) => StatLine | null): Column<R>[] =>
  columns.value.map((c) => ({
    key: c.key,
    label: c.label,
    initial: c.lowBetter ? 'asc' : 'desc',
    numeric: true,
    value: (r: R) => {
      const l = line(r)
      return l ? c.value(l) : -1
    },
    format: (r: R) => {
      const l = line(r)
      return l ? formatStat(c, l) : ''
    },
  }))

const careerColumns = computed<Column<CareerRow>[]>(() => [
  { key: 'year', label: 'Year', initial: 'asc', value: (r) => r.year, format: (r) => r.label },
  { key: 'team', label: 'Team', initial: 'asc', value: (r) => r.team },
  ...statCols<CareerRow>((r) => r.line),
])
const careerTotal = computed<CareerRow | undefined>(() =>
  career.value.length ? { key: 'total', year: 0, label: 'Total', team: `${career.value.length} yr`, line: sumLines(career.value.map((r) => r.line)), inProgress: false } : undefined,
)

const logColumns = computed<Column<GameLogRow>[]>(() => [
  { key: 'week', label: 'Wk', initial: 'asc', value: (r) => r.date, format: (r) => r.week },
  { key: 'opp', label: 'Opp', initial: 'asc', value: (r) => r.opponent },
  { key: 'result', label: 'Result', initial: 'asc', value: (r) => r.result, format: (r) => r.result || formatDate(r.date, { year: false }) },
  ...statCols<GameLogRow>((r) => r.line).map((c) => ({ ...c, format: (r: GameLogRow) => (r.line ? c.format!(r) : r.played && c.key === 'gp' ? 'DNP' : '') })),
])

// Escape is the front popup's (utils/layers).
const onKey = (e: KeyboardEvent) => {
  if (!card.playerId || !isFront(card.layer)) return
  if (e.key === 'ArrowRight') card.step(1)
  else if (e.key === 'ArrowLeft') card.step(-1)
}

// Swipe left for the next player of the list it was opened from, right for the previous (Jeff,
// Dec 14). Not on the stat tables, which scroll sideways themselves.
let touch: { x: number; y: number } | null = null
const SWIPE = 60
function onTouchStart(e: TouchEvent) {
  const t = e.touches[0]
  touch = t && card.list.length > 1 && !(e.target as HTMLElement).closest('.table-wrap') ? { x: t.clientX, y: t.clientY } : null
}
function onTouchEnd(e: TouchEvent) {
  const t = e.changedTouches[0]
  if (!touch || !t) return
  const dx = t.clientX - touch.x
  const dy = t.clientY - touch.y
  touch = null
  if (Math.abs(dx) >= SWIPE && Math.abs(dx) > 1.5 * Math.abs(dy)) card.step(dx < 0 ? 1 : -1)
}
const position = computed(() => (card.index >= 0 && card.list.length > 1 ? `${card.index + 1} of ${card.list.length}` : ''))

// Behind the face and skill chart, a wash of his team's color from the top-left corner, fading
// to the card's black by the bottom of the chart and about 80% across (Jeff, Dec 14, after
// sleeper.app). A near-black main color uses the accent instead.
const backdrop = computed(() => {
  const c = faceColors.value
  const dark = (hex: string) => {
    const n = parseInt(hex.slice(1), 16)
    return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) < 40
  }
  const color = dark(c.primary) ? c.accent : c.primary
  return { background: `radial-gradient(ellipse 80% 100% at 0% 0%, ${color}4d 0%, ${color}3a 40%, ${color}14 75%, transparent 100%)` }
})
onMounted(() => window.addEventListener('keydown', onKey))
onUnmounted(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <Teleport to="body">
    <div v-if="header && player" class="overlay" :style="{ zIndex: card.layer }" @click.self="card.close()">
      <div class="card" role="dialog" aria-modal="true" :aria-label="header.name" @touchstart.passive="onTouchStart" @touchend.passive="onTouchEnd">
        <header class="top">
          <div class="identity" :style="backdrop">
            <div class="portrait">
              <PlayerFace class="photo" :player-id="player.id" :colors="faceColors" :look="player.look" />
              <button class="chip" @click="editing = true">Edit Player</button>
            </div>
            <div class="info">
              <div class="title">
                <h2>{{ header.name }}</h2>
                <span v-if="position" class="position" aria-live="polite">{{ position }}</span>
                <button class="close" aria-label="Close" @click="card.close()">✕</button>
              </div>
              <p class="team">{{ header.positionLabel }} · {{ header.team }}</p>
              <!-- The roster's skill chart, larger, as the chosen evaluator sees him -->
              <div v-if="skills" class="skills">
                <div class="skill-value">
                  <span class="skill-label">Value</span>
                  <ValueDot :value="skills.value" :spread="skills.spread" :others="skills.others" />
                </div>
                <div v-for="b in SKILL_BARS" :key="b.key" class="skill">
                  <span class="skill-label" :style="{ color: b.color }">{{ b.label }}</span>
                  <span class="track"><span class="fill" :style="{ width: `${Math.min(100, Math.max(0, skills.bars[b.key]))}%`, background: b.color }" /></span>
                </div>
                <div v-if="evaluators.length > 1" class="viewers" role="group" aria-label="Whose opinion">
                  <button
                    v-for="e in evaluators"
                    :key="e"
                    class="chip"
                    :class="{ active: e === shownViewer }"
                    :style="e === shownViewer ? undefined : { color: EVALUATOR_COLORS[e] }"
                    @click="viewer = e"
                  >
                    {{ EVALUATOR_LABELS[e] }}
                  </button>
                </div>
              </div>
              <dl class="vitals">
                <div><dt>Age</dt><dd>{{ header.age }}</dd></div>
                <div><dt>Ht</dt><dd>{{ header.height }}</dd></div>
                <div><dt>Wt</dt><dd>{{ header.weight }}</dd></div>
                <div><dt>Exp</dt><dd>{{ header.experience ? `${header.experience} yr` : 'Rookie' }}</dd></div>
              </dl>
            </div>
          </div>
          <nav class="tabs" role="tablist">
            <button v-for="t in TABS" :key="t.id" role="tab" :aria-selected="tab === t.id" :class="{ active: tab === t.id }" @click="tab = t.id">{{ t.label }}</button>
          </nav>
        </header>

        <div class="body">
          <template v-if="tab === 'summary'">
            <HonorsList :person-id="player.id" />
            <section>
              <h3>{{ latestYear !== null ? `${latestYear} Season` : 'Season' }}</h3>
              <p v-if="latestYear === null" class="note">No games played yet.</p>
              <p v-else-if="!latest || !latest.gp" class="note">Did not play in {{ latestYear }}.</p>
              <div v-else class="table-wrap">
                <table class="line">
                  <thead><tr><th v-for="g in groupLabels" :key="g.label" :colspan="g.span" class="group">{{ g.label }}</th></tr>
                    <tr><th v-for="c in columns" :key="c.key">{{ c.label }}</th></tr></thead>
                  <tbody><tr><td v-for="c in columns" :key="c.key">{{ formatStat(c, latest) }}</td></tr></tbody>
                </table>
              </div>
            </section>

            <section>
              <h3>Career</h3>
              <p v-if="!career.length" class="note">No professional games yet.</p>
              <SortableTable v-else :columns="careerColumns" :rows="career" :row-key="(r) => r.key" :footer="careerTotal" default-sort="year" />
              <p v-if="career.some((r) => r.inProgress)" class="note small">* season in progress</p>
            </section>

            <section v-if="injury">
              <h3>Injury</h3>
              <p class="note">He {{ injury.what }}. He should be back around {{ formatDate(injury.back) }}.</p>
            </section>

            <section>
              <h3>Reports</h3>
              <p v-if="!reports.length" class="note">No reports.</p>
              <article v-for="r in reports" :key="r.who" class="report">
                <h4 :style="{ color: EVALUATOR_COLORS[r.who] }">{{ r.label }} <span class="value">Value {{ r.value }}</span></h4>
                <p>{{ r.text }}</p>
              </article>
            </section>
          </template>

          <template v-else-if="tab === 'log'">
            <section>
              <h3>{{ log ? `${log.year} Game Log` : 'Game Log' }}</h3>
              <p v-if="!log || !log.rows.length" class="note">No games on his schedule.</p>
              <SortableTable v-else :columns="logColumns" :rows="log.rows" :row-key="(r) => r.key" default-sort="week" />
            </section>
          </template>

          <template v-else>
            <section>
              <h3>Contract</h3>
              <p v-if="contract" class="contract">
                {{ formatSalary(contract.salary) }} a year, {{ contract.startYear === contract.endYear ? contract.startYear : `${contract.startYear}–${contract.endYear}` }}
                · {{ contract.guarantee }}
                <template v-if="contract.left > 0"> · {{ contract.left }} more season{{ contract.left === 1 ? '' : 's' }} after this one</template>
                <template v-if="contract.expired"> · expired; settled in Free Agency</template>
              </p>
              <p v-else-if="heldBy" class="note">Unsigned. The {{ heldBy }} hold his rights; he is sitting out.</p>
              <p v-else class="note">Free agent.</p>
              <!-- The owner's requests for his own players (Player Acquisition §7) -->
              <div v-if="mine" class="requests">
                <button class="btn" @click="request('trade')">Explore Trade Offers</button>
                <button v-if="contract && !contract.expired" class="btn" @click="request('extend')">Explore Contract Extension</button>
              </div>
              <div v-else-if="contract && !contract.expired" class="requests">
                <button class="btn" @click="request('acquire')">Explore Trade</button>
              </div>
            </section>
            <section v-if="acquired.current || acquired.earlier.length">
              <h3>Acquisition</h3>
              <p v-if="acquired.current" class="contract">{{ acquired.current }}</p>
              <ul v-if="acquired.earlier.length" class="earlier">
                <li v-for="(t, i) in acquired.earlier" :key="i">{{ t }}</li>
              </ul>
            </section>
          </template>
        </div>
      </div>
      <EditPlayerDialog :open="editing" :player="player" :colors="faceColors" @close="editing = false" />
    </div>
    <div v-else-if="former" class="overlay" :style="{ zIndex: card.layer }" @click.self="card.close()">
      <FormerPersonCard :person="former" :position="position" @close="card.close()" @touchstart.passive="onTouchStart" @touchend.passive="onTouchEnd" />
    </div>
  </Teleport>
</template>

<style scoped>
.contract { margin: 0; font-size: 13px; line-height: 1.5; }
.requests { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.overlay { position: fixed; inset: 0; background: rgba(0, 0, 0, 0.6); display: flex; align-items: flex-end; justify-content: center; padding: 8px; }
.card {
  background: var(--panel); color: var(--ink); border: 2px solid var(--panel-light); box-shadow: 4px 4px 0 var(--shadow);
  /* Always about 90% of the screen (Jeff, Dec 14, after sleeper.app): big, but clearly a popup. */
  width: min(720px, 100%); height: 90vh; height: 90dvh; display: flex; flex-direction: column; min-height: 0;
}
.identity { display: grid; grid-template-columns: minmax(88px, 26%) 1fr; gap: 10px; align-items: start; margin: -10px -12px 0; padding: 10px 12px 0; }
.position { font-size: 11px; opacity: 0.6; white-space: nowrap; }
.photo { border: 0; }
.portrait .chip { white-space: nowrap; padding: 2px 6px; }
.portrait { display: grid; gap: 6px; justify-items: center; padding-bottom: 8px; }
.earlier { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; font-size: 12px; opacity: 0.8; }
.info { min-width: 0; }
.skills { display: grid; gap: 3px; margin: 0 0 8px; max-width: 320px; }
.skill, .skill-value { display: grid; grid-template-columns: 70px 1fr; gap: 8px; align-items: center; }
.skill-label { font-size: 11px; font-weight: bold; }
.skill-value .skill-label { color: var(--ink); opacity: 0.8; }
.track { height: 8px; background: rgba(255, 255, 255, 0.1); border: 1px solid rgba(244, 244, 244, 0.25); }
.fill { display: block; height: 100%; }
.viewers { display: flex; gap: 6px; margin-top: 4px; }
.chip { background: none; border: 1px solid var(--panel-light); color: var(--ink); font: inherit; font-size: 11px; padding: 2px 8px; cursor: pointer; }
.chip.active { color: var(--accent); border-color: var(--accent); }
.top { padding: 10px 12px 0; border-bottom: 2px solid var(--panel-light); flex: none; }
.title { display: flex; align-items: center; gap: 8px; }
.title h2 { margin: 0; font-size: 18px; flex: 1; }
.close { border: 0; background: none; color: var(--ink); font: inherit; font-size: 16px; cursor: pointer; min-width: 32px; min-height: 32px; }
.team { margin: 2px 0 6px; font-size: 13px; opacity: 0.85; }
.vitals { display: flex; gap: 16px; margin: 0 0 8px; }
.vitals div { display: grid; }
.vitals dt { font-size: 10px; text-transform: uppercase; opacity: 0.6; }
.vitals dd { margin: 0; font-size: 14px; }
.tabs { display: flex; gap: 4px; }
.tabs button { border: 0; border-bottom: 3px solid transparent; background: none; color: var(--ink); font: inherit; font-size: 13px; padding: 6px 10px; cursor: pointer; opacity: 0.75; }
.tabs button.active { border-bottom-color: var(--accent); color: var(--accent); opacity: 1; }
.body { overflow-y: auto; padding: 10px 12px 14px; display: grid; gap: 14px; min-height: 0; }
section { display: grid; gap: 6px; }
h3 { margin: 0; font-size: 12px; text-transform: uppercase; letter-spacing: 1px; color: var(--accent); }
.note { margin: 0; font-size: 12px; opacity: 0.8; }
.note.small { font-size: 11px; }
.table-wrap { overflow-x: auto; }
table.line { border-collapse: collapse; font-size: 12px; font-variant-numeric: tabular-nums; }
table.line th, table.line td { padding: 3px 6px; text-align: right; white-space: nowrap; }
table.line th { font-size: 11px; color: var(--accent); }
table.line th.group { text-align: center; opacity: 0.7; color: var(--ink); border-bottom: 1px solid var(--panel-light); }
.report { border-top: 1px solid var(--panel-light); padding-top: 6px; }
.report h4 { margin: 0 0 2px; font-size: 13px; display: flex; justify-content: space-between; }
.report .value { color: var(--ink); opacity: 0.7; font-size: 11px; font-weight: normal; }
.report p { margin: 0; font-size: 13px; line-height: 1.4; }
/* On its side (Jeff, Dec 31): who he is on the left, the rest on the right, each scrolling by itself. */
@media (orientation: landscape) and (max-height: 560px) {
  .card.card { display: grid; grid-template-columns: minmax(300px, 42%) minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); height: 100% !important; }
  .top { display: contents; }
  .identity { grid-row: 1 / -1; grid-column: 1; margin: 0; padding: 10px 12px; overflow-y: auto; border-right: 2px solid var(--panel-light); }
  .tabs { grid-column: 2; grid-row: 1; padding: 6px 12px 0; border-bottom: 2px solid var(--panel-light); }
  .body { grid-column: 2; grid-row: 2; }
  .title { flex-wrap: wrap; }
  .close { position: absolute; top: 8px; right: 14px; z-index: 1; min-width: 40px; }
  .card { position: relative; }
}
</style>
