<script setup lang="ts">
import { computed } from 'vue'
import BracketMatch from './BracketMatch.vue'
import { displayColor, teamColorsOf, teamFullName, teamNickname } from '@/engine/league/teamNames'
import type { PlayoffPicture } from '@/engine/season/bracketView'
import type { StandingsRow } from '@/engine/season/standingsView'
import { useGameStore } from '@/stores/game'

// The playoffs on the Standings screen (Jeff, Dec 29): the bracket as it would be if the season
// ended today, only its seeds before a game is played, and the real one with scores after that.
// Rounds run left to right and scroll within the panel.

const props = defineProps<{ picture: PlayoffPicture; rows: StandingsRow[] }>()
const game = useGameStore()

const mine = computed(() => game.game.userFranchiseId)
const teams = computed(() => {
  const record = new Map(props.rows.map((r) => [r.id, `${r.wins}-${r.losses}${r.ties ? `-${r.ties}` : ''}`]))
  return new Map([...game.game.franchises, ...game.game.foldedFranchises].map((f) => [f.id, {
    name: teamNickname(f), full: teamFullName(f), color: displayColor(teamColorsOf(f)), record: record.get(f.id) ?? '',
  }]))
})
/** The owner's side first, as in the standings. */
const pools = computed(() => {
  const own = game.game.league.alignment.conferences.find((c) => c.divisions.some((d) => d.teamIds.includes(mine.value)))?.id
  return [...props.picture.pools].sort((a, b) => Number(b.id === own) - Number(a.id === own))
})
const anyWinner = computed(() => pools.value.some((p) => p.seeds.some((x) => x.divisionWinner && x.teamId)))
const intro = computed(() => ({
  waiting: 'No games have been played yet, so these are only the seeds. Teams fill in after the first week.',
  projected: 'If the season ended today.',
  final: props.picture.champion ? '' : 'The field is set.',
}[props.picture.status]))
</script>

<template>
  <p v-if="intro" class="note">{{ intro }}</p>

  <section v-if="picture.champion" class="panel champion">
    <span class="note">Champion</span>
    <strong>{{ teams.get(picture.champion)?.full }}</strong>
  </section>

  <section v-for="p in pools" :key="p.id" class="panel">
    <h3>{{ p.name }}</h3>
    <div class="rounds">
      <div v-for="r in p.rounds" :key="r.name" class="round">
        <h4>{{ r.name }}</h4>
        <div class="games">
          <BracketMatch v-for="(b, i) in r.byes" :key="`bye-${i}`" :slots="[b]" bye :teams="teams" :mine="mine" />
          <BracketMatch v-for="m in r.games" :key="m.key" :slots="m.slots" :played="m.played" :teams="teams" :mine="mine" />
        </div>
      </div>
    </div>
    <template v-if="picture.status !== 'waiting'">
      <h4 class="list-head">Seeds</h4>
      <ol class="seeds">
        <li v-for="x in p.seeds" :key="x.seed" :class="{ mine: x.teamId === mine }">
          <span class="n">{{ x.seed }}</span>
          <span class="t">{{ teams.get(x.teamId!)?.full }}<small v-if="x.divisionWinner"> · division</small></span>
          <span>{{ teams.get(x.teamId!)?.record }}</span>
        </li>
      </ol>
      <p v-if="p.next.length" class="note">
        Next in line: <template v-for="(id, i) in p.next" :key="id">{{ i ? ', ' : '' }}<span :class="{ own: id === mine }">{{ teams.get(id)?.full }} ({{ teams.get(id)?.record }})</span></template>
      </p>
    </template>
  </section>

  <section class="panel">
    <h3>Championship</h3>
    <BracketMatch class="final" :slots="picture.final.slots" :played="picture.final.played" :teams="teams" :mine="mine" />
  </section>

  <p v-if="pools.some((p) => p.rounds.length > 1)" class="note">Each round pairs the best seed left with the lowest, so later matchups depend on who wins.<template v-if="anyWinner"> Division winners are seeded first.</template></p>
</template>

<style scoped>
.panel { min-width: 0; }
h3 { margin: 0 0 6px; font-size: 13px; }
h4 { margin: 0 0 4px; font-size: 11px; font-weight: normal; opacity: 0.75; text-transform: uppercase; }
.rounds { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 4px; }
.round { flex: 1 0 150px; display: flex; flex-direction: column; }
.games { flex: 1; display: flex; flex-direction: column; justify-content: space-around; gap: 8px; }
.list-head { margin-top: 10px; }
.seeds { list-style: none; margin: 0; padding: 0; font-size: 12px; font-variant-numeric: tabular-nums; }
.seeds li { display: grid; grid-template-columns: 18px minmax(0, 1fr) auto; gap: 6px; padding: 2px 0; }
.n { text-align: right; color: var(--accent); }
small { opacity: 0.7; }
.mine, .own { color: var(--accent); }
.final { max-width: 260px; }
.champion { display: grid; gap: 2px; }
.champion strong { color: var(--accent); font-size: 16px; }
.note { margin: 0; opacity: 0.8; font-size: 12px; }
.seeds + .note { margin-top: 6px; }
</style>
