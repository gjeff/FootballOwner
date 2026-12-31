<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import MainScreen from '@/components/layout/MainScreen.vue'
import GameDetailsDialog from '@/components/game/GameDetailsDialog.vue'
import SpeedControls from '@/components/game/SpeedControls.vue'
import WeekGameCard, { weekMs, type WeekGame } from '@/components/game/WeekGameCard.vue'
import { describeDecision } from '@/engine/acquisition/view'
import { weeksIn } from '@/engine/calendar/plan'
import { gameColors, teamShortName } from '@/engine/league/teamNames'
import { injuryPhrase, weeksOut } from '@/engine/players/injuries'
import { recordOf } from '@/engine/news/review'
import { playersOfGame, quickHighlight, topOffense } from '@/engine/season/playersOfGame'
import { simRules } from '@/engine/sim/rules'
import { MANDATORY_INJURY_DAYS } from '@/data/sim'
import { settingsStorage, type GameSpeed } from '@/services/settingsStorage'
import { useAttentionStore } from '@/stores/attention'
import { useGameStore } from '@/stores/game'
import { PHASE_TITLES, type PendingDecision } from '@/types/game'
import { formatDate } from '@/utils/format'
import { weekName } from '@/utils/weekLabel'
import { takeWeeksAsked } from './advanceFlow'

// Play Next X Weeks (Jeff, Dec 28): the owner's games one after another, each added below the
// last. On Slow and 1x he presses Next for each; faster, or after Skip, they keep coming. Every
// week is played and saved only when its turn comes, so he can stop after any of them (Stop Here
// lets that game finish and stays on the page), and
// nothing about this screen is stored. Anything that needs him stops it. After the weeks he asked
// for he can keep going, one Next at a time, to the end of the regular season; Done leads to the
// Standings.

const router = useRouter()
const store = useGameStore()
const attention = useAttentionStore()
const g = computed(() => store.game)

/** The top four on offense (Jeff, Dec 28). */
const TOP_OFFENSE = 4
/** How long a finished week stays before the next, at 1x. */
const HOLD_MS = 4000
/** From this speed up, the weeks follow one another by themselves. */
const AUTO_FROM: GameSpeed = 2

const asked = takeWeeksAsked()
const weeks = shallowRef<WeekGame[]>([])
/** The game he is looking into. The weeks wait for him while he does. */
const details = shallowRef<WeekGame | null>(null)
const speed = ref<GameSpeed>(1)
const skipping = ref(false)
/** He pressed Stop Here: the game on the screen plays out, and no more come by themselves (Jeff, Dec 30). */
const stopped = ref(false)
const elapsed = ref(0)
/** The week being played now, while the engine works. */
const working = ref('')
/** What stopped him, if something did. */
const alert = ref('')
const blocked = ref(false)
let gone = false

/** Weeks of the regular season he can still play; none while a required decision waits. */
const left = computed(() => {
  const c = g.value.clock
  if (blocked.value || c.phase !== 'RegularSeason' || c.gameWeek === null || !g.value.yearPlan) return 0
  return weeksIn(g.value.yearPlan, 'RegularSeason').length - c.gameWeek + 1
})
const nextWeek = computed(() => weekName(g.value.clock.phase, g.value.clock.gameWeek))
const revealed = computed(() => !weeks.value.length || elapsed.value >= weekMs(weeks.value.at(-1)!))
/** Whether the weeks he asked for are still coming; past them, each one takes a Next. */
const more = computed(() => !stopped.value && left.value > 0 && weeks.value.length < asked)
const finishing = computed(() => stopped.value && (!!working.value || !revealed.value))
const auto = computed(() => more.value && (skipping.value || speed.value >= AUTO_FROM) && !alert.value)

const title = computed(() => {
  const [a, b] = [weeks.value[0]?.week, weeks.value.at(-1)?.week]
  return !a ? 'Season' : a === b ? a : `${a} to ${b}`
})

/** The week just played, with what is worth showing of the owner's game. */
function summary(week: string): WeekGame {
  const s = g.value
  const me = s.userFranchiseId
  const last = s.season!.lastWeek!
  const r = last.results.find((x) => x.homeId === me || x.awayId === me)
  if (!r) return { key: last.key, week, game: null }
  const name = (id: string) => {
    const f = s.franchises.find((x) => x.id === id)
    return f ? teamShortName(s, f) : id
  }
  const stars = playersOfGame(s, r.gameId)
  const tag = quickHighlight(r, stars?.overall.name ?? null)
  const date = s.season!.games.find((x) => x.id === r.gameId)?.date ?? s.clock.date
  const ours = r.injuries.filter((i) => i.teamId === me && !i.catastrophic)
  // Everyone who will miss a game, and one of the scrapes for color (Jeff, Dec 30).
  const hurt = [...ours.filter((i) => i.days >= MANDATORY_INJURY_DAYS), ...ours.filter((i) => i.days < MANDATORY_INJURY_DAYS).slice(0, 1)].flatMap((i) => {
    const p = s.players.find((x) => x.id === i.playerId)
    return p ? [`${p.firstName} ${p.lastName} ${injuryPhrase(i.playerId, date, i.days, p.position)}. ${i.days >= MANDATORY_INJURY_DAYS ? `Out ${weeksOut(i.days)}.` : 'He should be ready next week.'}`] : []
  })
  return {
    key: last.key,
    week,
    game: {
      result: r, names: [name(r.homeId), name(r.awayId)], ownerSide: r.homeId === me ? 0 : 1, colors: gameColors(s, r.homeId, r.awayId),
      record: recordOf(s, me), periods: simRules(s).periods, offense: topOffense(s, r, me, TOP_OFFENSE),
      highlight: tag ? { title: tag.title ? (/[!?.:]$/.test(tag.title) ? tag.title : `${tag.title}:`) : 'Highlight:', text: tag.text, good: tag.titleStatus === 'Green' } : null,
      hurt, stars,
    },
  }
}

function what(d: PendingDecision): string {
  if (d.kind === 'tradeOffer' || d.kind === 'personnelAcquisition' || d.kind === 'importantRelease') return describeDecision(g.value, d)
  if (d.kind === 'catastrophicInjury') return 'A player suffered a catastrophic injury.'
  if (d.kind === 'strikeOnset') return 'The players are on strike.'
  if (d.kind === 'staffVacancy') return 'A job on your staff is open.'
  return 'Something needs your attention.'
}

async function playNext() {
  if (working.value || left.value <= 0) return
  const week = nextWeek.value
  const before = g.value.season?.lastWeek?.key
  alert.value = ''
  working.value = week
  // What is on the screen is over: show the rest of it.
  elapsed.value = Infinity
  void follow()
  const outcome = await store.advance({ kind: 'playWeek', continued: weeks.value.length > 0 }, { quiet: true })
  working.value = ''
  if (gone || !outcome) return
  if (outcome.stop.reason === 'gameOver') return void router.push({ name: 'entry' })
  if (g.value.season?.lastWeek && g.value.season.lastWeek.key !== before) {
    elapsed.value = 0
    weeks.value = [...weeks.value, summary(week)]
  }
  if (outcome.stop.reason === 'decision') {
    const ids = outcome.stop.decisionIds
    const d = g.value.decisions.find((x) => ids.includes(x.id))
    alert.value = d ? what(d) : 'Something needs your attention.'
    blocked.value = g.value.decisions.some((x) => x.mandatory)
  }
  void follow()
}

// The clock behind the reveal. Elapsed time counts at 1x, so changing speed needs no rescaling.
let raf = 0
let last = 0
function tick(now: number) {
  raf = requestAnimationFrame(tick)
  // The page stands still while a week is simulated; that time isn't part of the show.
  const dt = Math.min(100, last ? now - last : 0)
  last = now
  if (working.value || details.value || !weeks.value.length) return
  elapsed.value += skipping.value ? Infinity : dt * speed.value
  if (auto.value && (skipping.value || elapsed.value >= weekMs(weeks.value.at(-1)!) + HOLD_MS)) void playNext()
}

function setSpeed(s: GameSpeed) {
  speed.value = s
  // Choosing a speed ends a Skip.
  skipping.value = false
  void settingsStorage.save({ gameSpeed: s })
}
function skip() {
  skipping.value = true
}

// Keep the newest part of the list in view as it comes in.
const end = ref<HTMLElement | null>(null)
async function follow() {
  await nextTick()
  end.value?.scrollIntoView({ block: 'end', behavior: skipping.value ? 'auto' : 'smooth' })
}
const steps = computed(() => Math.floor(Math.min(elapsed.value, 1e6) / 300))
watch(steps, (_, was) => {
  // Until it is all there; after that he can scroll back in peace.
  const w = weeks.value.at(-1)
  if (w && was * 300 <= weekMs(w) + 600) void follow()
})

/** To the Standings (Jeff, Dec 28); or, when something stopped him, to where he can deal with it. The last week's review stays on the Overview. */
function leave() {
  if (alert.value || !weeks.value.length) {
    if (alert.value) attention.request('New things need your attention.')
    void router.push({ name: 'game' })
  } else void router.push({ name: 'league-standings' })
}

onMounted(async () => {
  if (!asked) return void router.replace({ name: 'game' })
  speed.value = (await settingsStorage.load()).gameSpeed
  if (gone) return
  raf = requestAnimationFrame(tick)
  void playNext()
})
onUnmounted(() => {
  gone = true
  cancelAnimationFrame(raf)
})
</script>

<template>
  <MainScreen :title="PHASE_TITLES[g.clock.phase]" :subtitle="formatDate(g.clock.date)" show-nav :nav-title="title" hold-dialogs>
    <WeekGameCard v-for="(w, i) in weeks" :key="w.key" :week="w" :elapsed="i === weeks.length - 1 ? elapsed : Infinity" @details="details = w" />
    <p v-if="working" class="working" role="status">Setting up {{ working }}…</p>
    <div ref="end" class="end" />

    <!-- Always in reach, under the newest game -->
    <section class="panel controls">
      <p v-if="alert && revealed" class="alert">{{ alert }}</p>
      <SpeedControls class="speeds" :speed="speed" :can-skip="!skipping && (more || !revealed)" @speed="setSpeed" @skip="skip" />
      <div class="moves">
        <button v-if="more" class="btn" @click="stopped = true">Stop Here</button>
        <button v-else-if="finishing" class="btn" disabled>Finishing This Game…</button>
        <button v-else class="btn" :class="{ go: revealed && !working }" :disabled="!!working" @click="leave">Done</button>
        <button v-if="left > 0" class="btn" :class="{ go: more && !auto }" :disabled="!!working" @click="playNext">Next</button>
      </div>
    </section>

    <!-- A finished game in full (Jeff, Dec 30). Its plays are only here while this screen is open. -->
    <GameDetailsDialog :result="details?.game?.result ?? null" :title="details?.game ? `${details.week}: ${details.game.names[1]} at ${details.game.names[0]}` : ''" @close="details = null" />
  </MainScreen>
</template>

<style scoped>
.working { margin: 0; text-align: center; font-size: 13px; }
.end { height: 1px; margin-top: -1px; scroll-margin-bottom: 190px; }
.controls { position: sticky; bottom: calc(var(--ticker-height) + 8px + env(safe-area-inset-bottom, 0px)); z-index: 4; display: grid; gap: 8px; padding: 8px; }
.speeds { justify-content: center; }
.moves { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 8px; }
@media (orientation: landscape) and (max-height: 560px) {
  .controls { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); align-items: center; padding: 5px 8px; }
  .alert { grid-column: 1 / -1; }
  .moves .btn { min-height: 34px; padding: 4px 10px; }
  .end { scroll-margin-bottom: 100px; }
}
.alert { margin: 0; font-size: 13px; line-height: 1.35; color: var(--accent); }
</style>
