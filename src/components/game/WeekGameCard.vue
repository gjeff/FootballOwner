<script lang="ts">
import type { GameResult } from '@/engine/sim/types'
import type { NamedPlayer, PlayersOfGame } from '@/engine/season/playersOfGame'

/** One week of Play Next X Weeks, held only while that screen is open. */
export interface WeekGame {
  key: string
  week: string
  /** Null in a week the owner's team doesn't play. */
  game: {
    result: GameResult
    /** Home then away. */
    names: [string, string]
    ownerSide: 0 | 1
    colors: Record<string, string>
    /** His record after this game. */
    record: string
    periods: number
    offense: NamedPlayer[]
    highlight: { title: string; text: string; good: boolean } | null
    /** Players of his hurt badly enough to miss games. */
    hurt: string[]
    stars: PlayersOfGame | null
  } | null
}

const GAME_MS = 4000
const STEP_MS = 600
/** Milliseconds at 1x until everything about this week is on the screen. */
export const weekMs = (w: WeekGame) => (w.game ? GAME_MS + STEP_MS * (w.game.offense.length + 3) : 600)
</script>

<script setup lang="ts">
import { computed } from 'vue'
import { usePlayerCardStore } from '@/stores/playerCard'
import { frameAt, gameMs, periodLabel, revealedPlay, revealedScore } from '@/engine/sim/playback'
import PlayersOfTheGame from './PlayersOfTheGame.vue'

// One of the owner's games in Play Next X Weeks (Jeff, Dec 28): the score runs to its final, then
// his top players on offense, a highlight, and the players of the game come in one after another.

const props = defineProps<{ week: WeekGame; /** Milliseconds in, at 1x. */ elapsed: number }>()
const emit = defineEmits<{ details: [] }>()
const card = usePlayerCardStore()

const frame = computed(() => {
  const r = props.week.game?.result
  if (!r) return null
  return props.elapsed >= GAME_MS ? frameAt(r, 0, 0) : frameAt(r, props.elapsed, gameMs(1) / GAME_MS)
})
const score = computed(() => (frame.value ? revealedScore(props.week.game!.result, frame.value) : [0, 0]))
const status = computed(() => {
  const x = props.week.game!
  if (!frame.value || frame.value.done) return x.result.overtimePeriods ? 'Final (OT)' : 'Final'
  return periodLabel(x.periods, revealedPlay(x.result, frame.value)?.period ?? 1)
})
const verdict = computed(() => {
  const x = props.week.game!
  return x.result.winner === null ? 'Tie' : x.result.winner === x.ownerSide ? 'Win' : 'Loss'
})
/** How many of the things after the score are showing. */
const shown = computed(() => Math.floor((props.elapsed - GAME_MS) / STEP_MS))
const after = computed(() => props.week.game?.offense.length ?? 0)
</script>

<template>
  <section class="panel week" :style="week.game?.colors">
    <h2>
      <span>{{ week.week }}</span>
      <span v-if="week.game && frame?.done" class="verdict">{{ verdict }}<template v-if="week.game.record"> · {{ week.game.record }}</template></span>
    </h2>
    <p v-if="!week.game" class="idle">Your team had the week off.</p>
    <template v-else>
      <!-- Away on the left, home on the right, as on the game screen. -->
      <component :is="frame?.done ? 'button' : 'div'" class="score" :aria-label="frame?.done ? `${week.week}: game details` : undefined" @click="frame?.done && emit('details')">
        <span class="team away"><span class="name">{{ week.game.names[1] }}</span><span class="points">{{ score[1] }}</span></span>
        <span class="status">{{ status }}</span>
        <span class="team home"><span class="name">{{ week.game.names[0] }}</span><span class="points">{{ score[0] }}</span></span>
        <span v-if="frame?.done" class="more">Game details ›</span>
      </component>
      <ul v-if="shown >= 0" class="lines">
        <li v-for="p in week.game.offense.slice(0, shown + 1)" :key="p.id" class="in">
          <button class="player" @click="card.open(p.id)">{{ p.name }}</button> <span class="pos">{{ p.position }}</span>
          <span class="did">{{ p.text }}</span>
        </li>
      </ul>
      <template v-if="shown >= after">
        <p v-if="week.game.highlight" class="highlight in" :class="{ good: week.game.highlight.good }"><strong>{{ week.game.highlight.title }}</strong> {{ week.game.highlight.text }}</p>
        <p v-for="h in week.game.hurt" :key="h" class="hurt in"><span aria-hidden="true">✚</span> {{ h }}</p>
      </template>
      <PlayersOfTheGame v-if="week.game.stars && shown > after" class="in stars" :players="week.game.stars" />
    </template>
  </section>
</template>

<style scoped>
.week { display: grid; gap: 10px; }
h2 { display: flex; justify-content: space-between; margin: 0; }
.verdict { color: var(--ink); }
.idle { margin: 0; font-size: 13px; }
.more { grid-column: 1 / -1; text-align: center; font-size: 12px; color: var(--accent); }
button.score { width: 100%; padding: 0; background: none; border: 0; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.score { display: grid; grid-template-columns: 1fr auto 1fr; gap: 10px; align-items: center; }
.team { display: grid; min-width: 0; }
.team.home { text-align: right; border-right: 3px solid var(--team-0); padding-right: 8px; }
.team.away { border-left: 3px solid var(--team-1); padding-left: 8px; }
.name { font-size: 12px; font-weight: bold; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.points { font-size: 26px; font-weight: bold; line-height: 1.1; }
.home .points { color: var(--team-0); }
.away .points { color: var(--team-1); }
.status { font-size: 12px; opacity: 0.8; }
.lines { list-style: none; margin: 0; padding: 0; display: grid; gap: 5px; font-size: 12px; }
.player { font: inherit; font-weight: bold; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; text-decoration: underline dotted; text-underline-offset: 2px; }
.pos { font-size: 10px; opacity: 0.65; }
.did { margin-left: 6px; }
.highlight, .hurt { margin: 0; font-size: 12px; line-height: 1.4; }
.highlight strong { color: var(--team-other); }
.highlight.good strong { color: var(--good); }
.hurt span { color: var(--bad); }
.stars { padding-top: 10px; border-top: 1px solid var(--panel-light); }
.in { animation: in 0.25s ease-out; }
@keyframes in { from { opacity: 0; transform: translateY(6px); } }
@media (prefers-reduced-motion: reduce) { .in { animation: none; } }
</style>
