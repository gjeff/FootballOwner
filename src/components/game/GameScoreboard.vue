<script setup lang="ts">
import { computed } from 'vue'
import type { GameResult } from '@/engine/sim/types'
import { clockText, completedDrives, DRIVE_LABEL, periodLabel, revealedPeriodScores, revealedPlay, revealedScore, type Frame } from '@/engine/sim/playback'

// Scoreboard from the Gameplay POC: both scores, period and clock, the last drive's result and
// points by period. Everything is read from the stored result as far as it has been revealed.

const props = defineProps<{
  result: GameResult
  frame: Frame
  names: [string, string]
  /** Regulation periods and their length under the game's rules. */
  periods: number
  periodSeconds: number
}>()

const score = computed(() => revealedScore(props.result, props.frame))
const byPeriod = computed(() => revealedPeriodScores(props.result, props.frame))
const play = computed(() => revealedPlay(props.result, props.frame))
const period = computed(() => play.value?.period ?? 1)
const clock = computed(() => {
  if (props.frame.done) return '0:00'
  return clockText(play.value?.clock ?? props.periodSeconds)
})
const lastDrive = computed(() => completedDrives(props.result, props.frame).at(-1))
const status = computed(() => {
  if (props.frame.done) return props.result.overtimePeriods ? 'FINAL (OT)' : 'FINAL'
  const d = lastDrive.value
  return d ? `${props.names[d.team].toUpperCase()} • ${DRIVE_LABEL[d.result]}` : 'KICKOFF'
})
const columns = computed(() => byPeriod.value[0].map((_, i) => i + 1))
const shown = (p: number) => props.frame.done || p <= period.value
const possession = computed(() => (props.frame.done ? null : (play.value?.offense ?? null)))
</script>

<template>
  <section class="panel scoreboard">
    <div class="main">
      <!-- Sports convention (Jeff, Dec 12): away on the left (and on top), home on the right (and below). -->
      <div class="team away left" :class="{ possession: possession === 1 }">
        <span class="name">{{ names[1] }}<span v-if="possession === 1" class="ball" title="Possession"> ●</span></span>
        <span class="score">{{ score[1] }}</span>
      </div>
      <div class="clock">
        <span class="pill">{{ periodLabel(periods, frame.done ? periods + result.overtimePeriods : period) }}</span>
        <span class="time">{{ clock }}</span>
        <span class="status">{{ status }}</span>
      </div>
      <div class="team home right" :class="{ possession: possession === 0 }">
        <span class="name"><span v-if="possession === 0" class="ball" title="Possession">● </span>{{ names[0] }}</span>
        <span class="score">{{ score[0] }}</span>
      </div>
    </div>
    <table class="periods">
      <thead>
        <tr>
          <th class="team-col">Team</th>
          <th v-for="p in columns" :key="p" :class="{ active: !frame.done && p === period }">{{ periodLabel(periods, p) }}</th>
          <th class="total">Tot</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="t in [1, 0] as const" :key="t" :class="t === 0 ? 'home' : 'away'">
          <td class="team-col">{{ names[t] }}</td>
          <td v-for="p in columns" :key="p" :class="{ active: !frame.done && p === period }">{{ shown(p) ? byPeriod[t][p - 1] : '-' }}</td>
          <td class="total">{{ score[t] }}</td>
        </tr>
      </tbody>
    </table>
  </section>
</template>

<style scoped>
.scoreboard { display: grid; gap: 10px; }
.main { display: grid; grid-template-columns: 1fr auto 1fr; gap: 8px; align-items: center; }
.team { display: flex; flex-direction: column; padding: 6px 8px; background: rgba(255, 255, 255, 0.04); border: 1px solid transparent; min-width: 0; }
.team.left { align-items: flex-start; }
.team.home { border-right: 3px solid var(--team-0, var(--good)); }
.team.right { align-items: flex-end; }
.team.away { border-left: 3px solid var(--team-1, var(--accent)); }
.team.possession { border-color: rgba(244, 250, 250, 0.35); }
.name { font-size: 11px; font-weight: bold; text-transform: uppercase; letter-spacing: 1px; opacity: 0.85; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
.ball { color: var(--accent); }
.score { font-size: 26px; font-weight: bold; line-height: 1.1; }
.home .score, tr.home td { color: var(--team-0, var(--good)); }
.away .score, tr.away td { color: var(--team-1, var(--accent)); }
.clock { display: flex; flex-direction: column; align-items: center; padding: 2px 10px; min-width: 96px; border-left: 1px solid rgba(255, 205, 117, 0.25); border-right: 1px solid rgba(255, 205, 117, 0.25); }
.pill { font-size: 11px; font-weight: bold; padding: 1px 6px; background: var(--accent); color: var(--panel); }
.time { font-size: 20px; font-weight: bold; letter-spacing: 1px; margin-top: 4px; }
.status { font-size: 9px; margin-top: 4px; opacity: 0.75; white-space: nowrap; }
.periods { width: 100%; border-collapse: collapse; font-size: 11px; text-align: center; border-top: 1px solid rgba(255, 205, 117, 0.3); }
.periods th { opacity: 0.7; padding: 6px 4px 4px; border-bottom: 1px solid rgba(244, 250, 250, 0.15); }
.periods td { padding: 3px 4px; }
.periods tbody td:not(.team-col):not(.total) { color: var(--ink); }
.team-col { text-align: left; font-weight: bold; width: 34%; white-space: nowrap; }
.total { font-weight: bold; border-left: 1px solid rgba(244, 250, 250, 0.15); }
th.active { color: var(--accent); opacity: 1; }
td.active { background: rgba(255, 205, 117, 0.08); }
</style>
