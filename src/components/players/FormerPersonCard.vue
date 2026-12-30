<script setup lang="ts">
import { computed } from 'vue'
import SortableTable, { type Column } from '@/components/ui/SortableTable.vue'
import CoachFace from '@/components/staff/CoachFace.vue'
import HonorsList from './HonorsList.vue'
import PlayerFace from './PlayerFace.vue'
import { careerRows, formatStat, statColumnsFor, statGroupsFor, sumLines, type CareerRow, type FormerPerson } from '@/engine/players/card'
import { teamColorsOf, teamFullName } from '@/engine/league/teamNames'
import { useGameStore } from '@/stores/game'
import { teamWash } from '@/utils/teamWash'
import type { Position } from '@/types/people'

// The card of a player or coach who has left the game (Jeff, Dec 30), opened from an old award, a
// box score or the leaders: who he was, how he left, his honors and his career.
const props = defineProps<{ person: FormerPerson; position?: string }>()
const emit = defineEmits<{ close: [] }>()
const store = useGameStore()

const club = computed(() => [...store.game.franchises, ...store.game.foldedFranchises].find((f) => f.id === props.person.teamId))
const colors = computed(() => (club.value ? teamColorsOf(club.value) : { primary: '#6b7280', accent: '#d1d5db' }))
const career = computed(() => (props.person.kind === 'player' ? careerRows(store.game, props.person.id) : []))
const played = computed(() => store.game.retired.find((r) => r.id === props.person.id)?.position as Position | undefined)
const columns = computed<Column<CareerRow>[]>(() => {
  const lines = career.value.map((r) => r.line)
  const stats = statColumnsFor(statGroupsFor({ position: played.value ?? 'OL', secondaryPosition: null }, lines), lines)
  return [
    { key: 'year', label: 'Year', initial: 'asc', value: (r) => r.year, format: (r) => r.label },
    { key: 'team', label: 'Team', initial: 'asc', value: (r) => r.team },
    ...stats.map((c): Column<CareerRow> => ({ key: c.key, label: c.label, initial: c.lowBetter ? 'asc' : 'desc', numeric: true, value: (r) => c.value(r.line), format: (r) => formatStat(c, r.line) })),
  ]
})
const total = computed<CareerRow | undefined>(() =>
  career.value.length ? { key: 'total', year: 0, label: 'Total', team: `${career.value.length} yr`, line: sumLines(career.value.map((r) => r.line)), inProgress: false } : undefined,
)
</script>

<template>
  <div class="former" role="dialog" aria-modal="true" :aria-label="person.name">
    <header :style="teamWash(colors)">
      <div class="portrait">
        <PlayerFace v-if="person.kind === 'player'" :player-id="person.id" :colors="colors" :look="person.look" />
        <CoachFace v-else :person-id="person.id" :age="person.age" :colors="colors" />
      </div>
      <div class="who">
        <div class="title">
          <h2>{{ person.name }}</h2>
          <span v-if="position" class="small">{{ position }}</span>
          <button class="close" aria-label="Close" @click="emit('close')">✕</button>
        </div>
        <p>{{ person.what }}<template v-if="club"> · Last with the {{ teamFullName(club) }}</template></p>
        <p class="left">{{ person.left }}</p>
        <p class="small">Born {{ person.birthYear }}, {{ person.age }} when he left · {{ person.seasons }} season{{ person.seasons === 1 ? '' : 's' }}<template v-if="person.careerWins"> · {{ person.careerWins }} wins as a head coach</template></p>
      </div>
    </header>
    <div class="scroll">
      <HonorsList :person-id="person.id" />
      <section v-if="person.kind === 'player'">
        <h3>Career</h3>
        <p v-if="!career.length" class="small">No statistics on record.</p>
        <SortableTable v-else :columns="columns" :rows="career" :row-key="(r) => r.key" :footer="total" default-sort="year" />
      </section>
    </div>
  </div>
</template>

<style scoped>
.former { background: var(--panel); color: var(--ink); border: 2px solid var(--panel-light); box-shadow: 4px 4px 0 var(--shadow); width: min(720px, 100%); max-height: 90dvh; display: flex; flex-direction: column; min-height: 0; }
header { flex: none; display: flex; gap: 12px; padding: 10px 12px; border-bottom: 2px solid var(--panel-light); background: radial-gradient(ellipse 80% 100% at 0% 0%, var(--wash-a), var(--wash-b) 40%, var(--wash-c) 75%, transparent); }
.portrait { flex: none; width: 88px; }
.who { flex: 1; min-width: 0; display: grid; gap: 4px; align-content: start; }
.title { display: flex; align-items: center; gap: 8px; }
h2 { margin: 0; font-size: 18px; flex: 1; }
p { margin: 0; font-size: 13px; line-height: 1.4; }
.left { color: var(--accent); }
.small { font-size: 12px; opacity: 0.8; }
.close { border: 0; background: none; color: var(--ink); font: inherit; font-size: 16px; cursor: pointer; min-width: 32px; min-height: 32px; }
.scroll { overflow-y: auto; padding: 10px 12px 14px; display: grid; gap: 14px; min-height: 0; }
section { display: grid; gap: 6px; min-width: 0; }
h3 { margin: 0; font-size: 12px; text-transform: uppercase; letter-spacing: 1px; color: var(--accent); }
</style>
