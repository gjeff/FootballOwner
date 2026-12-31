<script setup lang="ts">
import { computed, ref } from 'vue'
import DriveChart from './DriveChart.vue'
import GameBoxScore from './GameBoxScore.vue'
import GameHighlights from './GameHighlights.vue'
import GameScoreboard from './GameScoreboard.vue'
import InjuryReport from './InjuryReport.vue'
import PlayersOfTheGame from './PlayersOfTheGame.vue'
import TeamTabs from './TeamTabs.vue'
import { gameColors, teamShortName } from '@/engine/league/teamNames'
import { boxPlayers } from '@/engine/season/boxPlayers'
import { playersOfGame } from '@/engine/season/playersOfGame'
import { frameAt, revealedHighlights, revealedStats } from '@/engine/sim/playback'
import { simRules } from '@/engine/sim/rules'
import type { GameResult } from '@/engine/sim/types'
import { useGameStore } from '@/stores/game'

// A finished game in full (Jeff, Dec 30): what the game screen shows once it is over, without
// playing it back. Used where the result is in hand but isn't the latest week's.
const props = defineProps<{ result: GameResult }>()
const store = useGameStore()
const g = computed(() => store.game)
const rules = computed(() => simRules(g.value))
const periodSeconds = computed(() => (rules.value.gameMinutes * 60) / rules.value.periods)
const nameOf = (id: string) => {
  const f = g.value.franchises.find((x) => x.id === id)
  return f ? teamShortName(g.value, f) : id
}
const names = computed<[string, string]>(() => [nameOf(props.result.homeId), nameOf(props.result.awayId)])
const team = ref<0 | 1>(props.result.awayId === g.value.userFranchiseId ? 1 : props.result.homeId === g.value.userFranchiseId ? 0 : props.result.winner === 1 ? 1 : 0)
const frame = frameAt(props.result, 0, 0)
const players = computed(() => boxPlayers(g.value, props.result))
const stars = computed(() => playersOfGame(g.value, props.result.gameId, team.value === 1 ? props.result.awayId : props.result.homeId))
</script>

<template>
  <div class="details" :style="gameColors(g, result.homeId, result.awayId)">
    <GameScoreboard :result="result" :frame="frame" :names="names" :periods="rules.periods" :period-seconds="periodSeconds" />
    <DriveChart :result="result" :frame="frame" :field-length="rules.fieldLength" :end-zone-depth="rules.endZoneDepth" />
    <GameHighlights :items="revealedHighlights(result, frame)" :periods="rules.periods">
      <div v-if="stars" class="best">
        <TeamTabs v-model="team" :names="names" />
        <PlayersOfTheGame :players="stars" />
      </div>
    </GameHighlights>
    <InjuryReport :result="result" :team="team" :players="players" :name="names[team]" />
    <GameBoxScore v-model:team="team" :stats="revealedStats(result, frame)" :players="players" :names="names" />
  </div>
</template>

<style scoped>
.details { display: grid; gap: 10px; min-width: 0; }
.best { display: grid; gap: 10px; margin-bottom: 10px; padding-bottom: 10px; border-bottom: 1px solid var(--panel-light); }
</style>
