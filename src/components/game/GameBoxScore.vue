<script setup lang="ts">
import { usePlayerCardStore } from '@/stores/playerCard'
import { computed, ref } from 'vue'
import type { StatKey, StatLine } from '@/engine/sim/types'

// Player box score from the Gameplay POC, filled from the engine's stat lines as they are
// revealed. Categories with nothing in them are hidden (no Passing table before the forward
// pass), and a two-way player appears in every table he earned a line in.

export interface BoxPlayer {
  id: string
  name: string
  position: string
  team: 0 | 1
}

const props = defineProps<{
  stats: Record<string, StatLine>
  players: BoxPlayer[]
  names: [string, string]
  /** Team shown first (the owner's, when he played). */
  initialTeam?: 0 | 1
}>()

const team = ref<0 | 1>(props.initialTeam ?? 0)

interface Column { key: StatKey | ((s: StatLine) => string | number); label: string }
interface Category { title: string; has: (s: StatLine) => boolean; sort: StatKey; columns: Column[] }

const v = (s: StatLine, k: StatKey) => s[k] ?? 0
const made = (m: StatKey, a: StatKey) => (s: StatLine) => `${v(s, m)}/${v(s, a)}`

const CATEGORIES: Category[] = [
  { title: 'Passing', has: (s) => v(s, 'passAtt') > 0, sort: 'passYds', columns: [{ key: made('passComp', 'passAtt'), label: 'C/A' }, { key: 'passYds', label: 'Yds' }, { key: 'passTd', label: 'TD' }, { key: 'passInt', label: 'Int' }] },
  { title: 'Rushing', has: (s) => v(s, 'rushAtt') > 0, sort: 'rushYds', columns: [{ key: 'rushAtt', label: 'Att' }, { key: 'rushYds', label: 'Yds' }, { key: 'rushTd', label: 'TD' }, { key: 'rushLong', label: 'Lng' }] },
  { title: 'Receiving', has: (s) => v(s, 'rec') > 0 || v(s, 'targets') > 0, sort: 'recYds', columns: [{ key: 'rec', label: 'Rec' }, { key: 'recYds', label: 'Yds' }, { key: 'recTd', label: 'TD' }, { key: 'recLong', label: 'Lng' }] },
  { title: 'Fumbles', has: (s) => v(s, 'fumbles') > 0, sort: 'fumbles', columns: [{ key: 'fumbles', label: 'Fum' }, { key: 'fumblesLost', label: 'Lost' }] },
  { title: 'Kicking', has: (s) => v(s, 'fga') + v(s, 'convKickAtt') > 0, sort: 'fgm', columns: [{ key: made('fgm', 'fga'), label: 'FG' }, { key: 'fgLong', label: 'Lng' }, { key: made('convKickMade', 'convKickAtt'), label: 'Conv' }] },
  { title: 'Punting', has: (s) => v(s, 'punts') > 0, sort: 'punts', columns: [{ key: 'punts', label: 'No' }, { key: 'puntGross', label: 'Yds' }, { key: (s) => (v(s, 'punts') ? (v(s, 'puntGross') / v(s, 'punts')).toFixed(1) : '0'), label: 'Avg' }] },
  { title: 'Returns', has: (s) => v(s, 'kr') + v(s, 'pr') > 0, sort: 'krYds', columns: [{ key: (s) => v(s, 'kr') + v(s, 'pr'), label: 'No' }, { key: (s) => v(s, 'krYds') + v(s, 'prYds'), label: 'Yds' }, { key: (s) => v(s, 'krTd') + v(s, 'prTd'), label: 'TD' }] },
  {
    title: 'Defense', has: (s) => v(s, 'tackles') + v(s, 'sacks') + v(s, 'int') + v(s, 'fumbleRec') + v(s, 'passesDefended') > 0, sort: 'tackles',
    columns: [{ key: 'tackles', label: 'Tkl' }, { key: 'tfl', label: 'TFL' }, { key: 'sacks', label: 'Sck' }, { key: (s) => v(s, 'int') + v(s, 'fumbleRec'), label: 'TO' }],
  },
]

// A player's name opens his Player Card (Jeff, Dec 13).
const card = usePlayerCardStore()
const roster = computed(() => props.players.filter((p) => p.team === team.value))
const sections = computed(() =>
  CATEGORIES.map((c) => ({
    ...c,
    rows: roster.value
      .map((p) => ({ player: p, line: props.stats[p.id] ?? {} }))
      .filter((r) => c.has(r.line))
      .sort((a, b) => v(b.line, c.sort) - v(a.line, c.sort)),
  })).filter((c) => c.rows.length),
)
// "Long" columns show a dash when there was nothing to measure (no field goal made, say).
const cell = (col: Column, s: StatLine) => {
  if (typeof col.key === 'function') return col.key(s)
  if (col.key.endsWith('Long') && s[col.key] === undefined) return '-'
  return v(s, col.key)
}
</script>

<template>
  <section class="panel box">
    <div class="head">
      <h2>Player Stats</h2>
      <div class="tabs" role="tablist">
        <button v-for="t in [1, 0] as const" :key="t" class="btn small" role="tab" :class="{ active: team === t }" :aria-selected="team === t" @click="team = t">{{ names[t] }}</button>
      </div>
    </div>
    <p v-if="!sections.length" class="empty">Waiting for the first completed drive...</p>
    <div v-for="c in sections" :key="c.title" class="group">
      <div class="label">{{ c.title }}</div>
      <table>
        <thead>
          <tr><th class="who">Player</th><th v-for="col in c.columns" :key="col.label">{{ col.label }}</th></tr>
        </thead>
        <tbody>
          <tr v-for="r in c.rows" :key="r.player.id">
            <td class="who"><button class="name" @click="card.open(r.player.id)">{{ r.player.name }}</button> <span class="pos">{{ r.player.position }}</span></td>
            <td v-for="col in c.columns" :key="col.label">{{ cell(col, r.line) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<style scoped>
.name { font: inherit; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; text-align: left; text-decoration: underline dotted; text-underline-offset: 2px; }
.box { display: grid; gap: 10px; }
.head { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding-bottom: 6px; border-bottom: 1px solid rgba(255, 205, 117, 0.3); }
.head h2 { margin: 0; }
.tabs { display: flex; gap: 4px; }
.tabs .btn.active { background: var(--accent); color: var(--panel); }
.empty { margin: 0; font-size: 12px; opacity: 0.7; text-align: center; }
.label { font-size: 11px; font-weight: bold; color: var(--good); text-transform: uppercase; letter-spacing: 1px; margin-bottom: 3px; }
table { width: 100%; border-collapse: collapse; font-size: 12px; text-align: right; }
th { opacity: 0.7; padding: 2px 4px; border-bottom: 1px solid rgba(244, 250, 250, 0.15); }
td { padding: 3px 4px; border-bottom: 1px solid rgba(244, 250, 250, 0.06); }
.who { text-align: left; width: 50%; }
.pos { font-size: 10px; opacity: 0.65; margin-left: 4px; }
</style>
