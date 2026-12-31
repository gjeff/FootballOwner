<script setup lang="ts">
import { gameColors, teamShortName } from '@/engine/league/teamNames'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import MainScreen from '@/components/layout/MainScreen.vue'
import GameScoreboard from '@/components/game/GameScoreboard.vue'
import DriveChart from '@/components/game/DriveChart.vue'
import GameBoxScore, { type BoxPlayer } from '@/components/game/GameBoxScore.vue'
import PlayersOfTheGame from '@/components/game/PlayersOfTheGame.vue'
import TeamTabs from '@/components/game/TeamTabs.vue'
import SpeedControls from '@/components/game/SpeedControls.vue'
import GameHighlights from '@/components/game/GameHighlights.vue'
import InjuryReport from '@/components/game/InjuryReport.vue'
import { useGameStore } from '@/stores/game'
import { simRules } from '@/engine/sim/rules'
import { frameAt, revealedHighlights, revealedStats } from '@/engine/sim/playback'
import { boxPlayers } from '@/engine/season/boxPlayers'
import { playersOfGame } from '@/engine/season/playersOfGame'
import { settingsStorage, type GameSpeed } from '@/services/settingsStorage'
import { PHASE_TITLES } from '@/types/game'
import { formatDate } from '@/utils/format'
import { weekName } from '@/utils/weekLabel'

// Game presentation (Engine §15; Owner Interaction §6). The Game Week is already simulated and
// committed; this screen only reveals the stored result, so watching, pausing, changing speed,
// skipping or reopening can never change it. Play Week opens the owner's game playing at the
// remembered speed; a result tapped on the Overview opens finished, with Play to watch it again.
// The arrows (or a swipe) move between the week's other games.

const route = useRoute()
const router = useRouter()
const store = useGameStore()
const g = computed(() => store.game)

const results = computed(() => g.value.season?.lastWeek?.results ?? [])
const mine = (r: { homeId: string; awayId: string }) => r.homeId === g.value.userFranchiseId || r.awayId === g.value.userFranchiseId
// The owner's game first, then the rest in schedule order.
const ordered = computed(() => [...results.value.filter(mine), ...results.value.filter((r) => !mine(r))])
const index = computed(() => Math.max(0, ordered.value.findIndex((r) => r.gameId === route.params.gameId)))
const result = computed(() => ordered.value[index.value] ?? null)

const rules = computed(() => simRules(g.value))
const periodSeconds = computed(() => (rules.value.gameMinutes * 60) / rules.value.periods)
const cityName = (id: string) => {
  const f = g.value.franchises.find((x) => x.id === id)
  return f ? teamShortName(g.value, f) : id
}
const names = computed<[string, string]>(() => (result.value ? [cityName(result.value.homeId), cityName(result.value.awayId)] : ['Home', 'Away']))
const scheduled = computed(() => g.value.season?.games.find((x) => x.id === result.value?.gameId) ?? null)
const navTitle = computed(() => {
  const s = scheduled.value
  const label = s ? weekName(s.phase, s.week) : 'Game'
  return `${label}: ${names.value[1]} at ${names.value[0]}${s?.neutral ? ' (neutral)' : ''}`
})

// Everyone who took the field, named the way the roster shows them ("B. Nix").
const players = computed<BoxPlayer[]>(() => (result.value ? boxPlayers(g.value, result.value) : []))
/** The team whose players of the game and stats are shown (Jeff, Dec 28): the owner's, or the winner in a game he had no part in. */
const team = ref<0 | 1>(0)
watch(() => result.value?.gameId, () => {
  const r = result.value
  if (r) team.value = mine(r) ? (r.awayId === g.value.userFranchiseId ? 1 : 0) : r.winner === 1 ? 1 : 0
}, { immediate: true })
const stars = computed(() => {
  const r = result.value
  return r ? playersOfGame(g.value, r.gameId, team.value === 1 ? r.awayId : r.homeId) : null
})
const teamColors = computed(() => (result.value ? gameColors(g.value, result.value.homeId, result.value.awayId) : {}))

// Playback: elapsed time at the current speed; Skip jumps to the end.
const speed = ref<GameSpeed>(1)
const elapsed = ref(0)
const playing = ref(false)
const skipped = ref(false)
let raf = 0
let last = 0

const frame = computed(() => {
  const r = result.value
  if (!r) return null
  return frameAt(r, skipped.value ? Infinity : elapsed.value, skipped.value ? 0 : speed.value)
})

function tick(now: number) {
  if (!playing.value) return
  if (last) elapsed.value += now - last
  last = now
  if (frame.value?.done) {
    playing.value = false
    return
  }
  raf = requestAnimationFrame(tick)
}
function play() {
  if (frame.value?.done) {
    elapsed.value = 0
    skipped.value = false
  }
  playing.value = true
  last = 0
  raf = requestAnimationFrame(tick)
}
function pause() {
  playing.value = false
  cancelAnimationFrame(raf)
}
function skip() {
  pause()
  skipped.value = true
}
function setSpeed(s: GameSpeed) {
  // Keep the same point in the game when the speed changes.
  elapsed.value = (elapsed.value * speed.value) / s
  speed.value = s
  void settingsStorage.save({ gameSpeed: s })
}

function open(autoplay: boolean) {
  pause()
  elapsed.value = 0
  skipped.value = !autoplay
  if (autoplay) play()
}
// After Play Week, or opened from the review, Done leads to the review (Jeff, Dec 15).
const toReview = computed(() => route.query.review === '1' && !!g.value.review)
const leave = () => router.push({ name: toReview.value ? 'review' : 'game' })
function step(d: number) {
  const list = ordered.value
  if (list.length < 2) return
  void router.replace({ name: 'game-day', params: { gameId: list[(index.value + d + list.length) % list.length]!.gameId }, query: toReview.value ? { review: '1' } : {} })
}
watch(() => result.value?.gameId, () => open(false))

onMounted(async () => {
  speed.value = (await settingsStorage.load()).gameSpeed
  open(route.query.autoplay === '1')
})
onUnmounted(() => cancelAnimationFrame(raf))
</script>

<template>
  <MainScreen
    :title="PHASE_TITLES[g.clock.phase]"
    :subtitle="formatDate(g.clock.date)"
    show-nav
    :nav-title="navTitle"
    :show-left-arrow="ordered.length > 1"
    :show-right-arrow="ordered.length > 1"
    hold-dialogs
    @previous="step(-1)"
    @next="step(1)"
  >
    <div v-if="result && frame" class="team-colors" :style="teamColors">
      <section class="panel controls">
        <div class="actions">
          <button class="btn small" @click="playing ? pause() : play()">{{ playing ? 'Pause' : frame.done ? 'Replay' : 'Play' }}</button>
          <!-- Once the game has been watched (or opened finished), leave from the top too (Jeff, Dec 12). -->
          <button v-if="frame.done" class="btn small go" @click="leave">Done</button>
        </div>
        <SpeedControls :speed="speed" :can-skip="!frame.done" @speed="setSpeed" @skip="skip" />
      </section>

      <GameScoreboard :result="result" :frame="frame" :names="names" :periods="rules.periods" :period-seconds="periodSeconds" />

      <!-- No running play text under the chart: even at 1x it changed too fast to read (Jeff, Dec 12). -->
      <DriveChart :result="result" :frame="frame" :field-length="rules.fieldLength" :end-zone-depth="rules.endZoneDepth" />

      <GameHighlights :key="result.gameId" :items="revealedHighlights(result, frame)" :periods="rules.periods">
        <!-- Once the game is over (Jeff, Dec 28). The tabs here and on the stats below move together. -->
        <div v-if="frame.done && stars" class="best">
          <TeamTabs v-model="team" :names="names" />
          <PlayersOfTheGame :players="stars" />
        </div>
      </GameHighlights>

      <InjuryReport v-if="frame.done" :result="result" :team="team" :players="players" :name="names[team]" />

      <GameBoxScore v-model:team="team" :stats="revealedStats(result, frame)" :players="players" :names="names" />
    </div>
    <section v-else class="panel">
      <p>No games have been played this week.</p>
    </section>

    <button class="btn" :class="{ go: !frame || frame.done }" @click="leave">Done</button>
  </MainScreen>
</template>

<style scoped>
.team-colors { display: contents; }
.controls { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 6px 8px; }
/* Not `stars`: PlayersOfTheGame's own class, and these rules would reach it. */
.best { display: grid; gap: 10px; margin-bottom: 10px; padding-bottom: 10px; border-bottom: 1px solid var(--panel-light); }
.actions { display: flex; gap: 4px; }
/* On its side: the score beside the field, then the rest in two columns. */
@media (orientation: landscape) and (max-height: 560px) {
  .team-colors { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.35fr); grid-template-rows: auto 1fr; gap: 8px; align-items: start; }
  .team-colors > :nth-child(3) { grid-column: 2; grid-row: 1 / 3; }
  .team-colors > :nth-child(2) { grid-row: 2; }
  .controls { padding: 5px 6px; gap: 4px; }
  .controls :deep(.btn) { padding: 6px 7px; font-size: 12px; }
}
</style>
