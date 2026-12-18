<script setup lang="ts">
import { displayColor, similarColors, teamColorsOf } from '@/engine/league/teamNames'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import MainScreen from '@/components/layout/MainScreen.vue'
import GameScoreboard from '@/components/game/GameScoreboard.vue'
import DriveChart from '@/components/game/DriveChart.vue'
import GameBoxScore, { type BoxPlayer } from '@/components/game/GameBoxScore.vue'
import GameHighlights from '@/components/game/GameHighlights.vue'
import { useGameStore } from '@/stores/game'
import { getCity } from '@/data/cities'
import { simRules } from '@/engine/sim/rules'
import { frameAt, gameMs, revealedHighlights, revealedStats } from '@/engine/sim/playback'
import { positionLabel } from '@/engine/league/positions'
import { settingsStorage } from '@/services/settingsStorage'
import { PHASE_TITLES } from '@/types/game'
import type { Position } from '@/types/people'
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
  return f ? getCity(f.cityId).name : id
}
const names = computed<[string, string]>(() => (result.value ? [cityName(result.value.homeId), cityName(result.value.awayId)] : ['Home', 'Away']))
const scheduled = computed(() => g.value.season?.games.find((x) => x.id === result.value?.gameId) ?? null)
const navTitle = computed(() => {
  const s = scheduled.value
  const label = s ? weekName(s.phase, s.week) : 'Game'
  return `${label}: ${names.value[1]} at ${names.value[0]}${s?.neutral ? ' (neutral)' : ''}`
})

// Everyone who took the field, named the way the roster shows them ("B. Nix").
const players = computed<BoxPlayer[]>(() => {
  const r = result.value
  if (!r) return []
  const people = new Map<string, { firstName: string; lastName: string; position?: Position }>()
  for (const p of g.value.players) people.set(p.id, p)
  for (const p of g.value.retired) if (!people.has(p.id)) people.set(p.id, p)
  return r.condition.map((c) => {
    const p = people.get(c.playerId)
    const position = p?.position ? positionLabel(g.value, p.position) : ''
    return { id: c.playerId, name: p ? `${p.firstName.charAt(0)}. ${p.lastName}` : 'Unknown', position, team: c.teamId === r.homeId ? 0 : 1 }
  })
})
const ownerSide = computed(() => (result.value?.awayId === g.value.userFranchiseId ? 1 : 0))
// Team colours (Jeff, Dec 14): each team in its own colors, drawn so they read on the dark
// screen. When both teams' colors look alike, the away team wears its accent; failing that, the
// owner's side keeps its color and the other side falls back to the palette's blue.
const teamColors = computed(() => {
  const r = result.value
  if (!r) return {}
  const colorOf = (id: string) => {
    const f = g.value.franchises.find((x) => x.id === id) ?? g.value.foldedFranchises?.find((x) => x.id === id)
    return f ? teamColorsOf(f) : { primary: '#38b764', accent: '#ffffff' }
  }
  const home = colorOf(r.homeId)
  const away = colorOf(r.awayId)
  const h = displayColor(home)
  let a = displayColor(away)
  if (similarColors(h, a)) a = displayColor({ primary: away.accent, accent: away.primary })
  if (similarColors(h, a)) a = 'var(--chart-2)'
  return { '--team-0': h, '--team-1': a, '--team-other': ownerSide.value === 0 ? a : h }
})

// Playback: elapsed time at the current speed; Skip jumps to the end.
const SPEEDS = [1, 2, 4] as const
const speed = ref<1 | 2 | 4>(1)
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
function setSpeed(s: 1 | 2 | 4) {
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
        <div class="speeds">
          <button v-for="s in SPEEDS" :key="s" class="btn small" :class="{ active: speed === s }" :title="`About ${Math.round(gameMs(s) / 1000)} seconds`" @click="setSpeed(s)">{{ s }}x</button>
          <button class="btn small" :disabled="frame.done" @click="skip">Skip</button>
        </div>
      </section>

      <GameScoreboard :result="result" :frame="frame" :names="names" :periods="rules.periods" :period-seconds="periodSeconds" />

      <!-- No running play text under the chart: even at 1x it changed too fast to read (Jeff, Dec 12). -->
      <DriveChart :result="result" :frame="frame" :field-length="rules.fieldLength" :end-zone-depth="rules.endZoneDepth" />

      <GameHighlights :key="result.gameId" :items="revealedHighlights(result, frame)" :periods="rules.periods" />

      <GameBoxScore :key="result.gameId" :stats="revealedStats(result, frame)" :players="players" :names="names" :initial-team="ownerSide" />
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
.actions,
.speeds { display: flex; gap: 4px; }
.speeds .btn.active { background: var(--accent); color: var(--panel); }
</style>
