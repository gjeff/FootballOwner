<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import type { GameResult } from '@/engine/sim/types'
import { DRIVE_LABEL, revealedPlay, type Frame } from '@/engine/sim/playback'

// Cumulative drive chart from the Gameplay POC, drawn from the game's rules rather than an image:
// field length, end zones and yard markers follow the rules the game was played under. Fixed
// orientation (Engine §15), matching the scoreboard (Jeff, Dec 12): the away team defends the left
// goal and drives left to right; the home team defends the right goal. Every drive stays on the
// chart (Jeff, Dec 13): the field scrolls vertically, following the latest drive unless the owner
// has scrolled back up, and the yard numbers stay pinned at the top. The active drive grows as it
// is revealed.

const props = withDefaults(
  defineProps<{
    result: GameResult
    frame: Frame
    fieldLength: number
    endZoneDepth: number
    /** Drive rows visible before the field scrolls. */
    rowsShown?: number
  }>(),
  { rowsShown: 12 },
)

const ROW = 16
const TOP = 8
/** Height of the pinned yard-number strip. */
const NUMBERS = 12
const MIN_HEIGHT = 140

// Horizontal layout in yards: a little sideline space, end zones, then the field.
const margin = computed(() => Math.max(4, props.fieldLength * 0.04))
const width = computed(() => props.fieldLength + 2 * (props.endZoneDepth + margin.value))
const goal = computed(() => margin.value + props.endZoneDepth)
const pct = (x: number) => (x / width.value) * 100

/** Position across the chart for a spot measured from the driving team's own goal line. */
const spot = (team: 0 | 1, ballOn: number) => goal.value + (team === 1 ? ballOn : props.fieldLength - ballOn)

const visible = computed(() => props.result.drives.slice(0, props.frame.driveIndex + 1).map((d, i) => ({ drive: d, index: i, row: i })))
const height = computed(() => Math.max(MIN_HEIGHT, visible.value.length * ROW + TOP * 2))
const viewport = computed(() => Math.max(MIN_HEIGHT, props.rowsShown * ROW + TOP * 2))

// Follow the newest drive, unless the owner has scrolled up to look at earlier ones.
const scroller = ref<HTMLElement | null>(null)
let following = true
function onScroll() {
  const el = scroller.value
  if (el) following = el.scrollTop + el.clientHeight >= el.scrollHeight - ROW
}
watch(() => visible.value.length, () => {
  if (!following) return
  void nextTick(() => {
    const el = scroller.value
    if (el) el.scrollTop = el.scrollHeight
  })
})

const current = computed(() => revealedPlay(props.result, props.frame))
function endOf(index: number) {
  const d = props.result.drives[index]!
  const done = props.frame.done || index < props.frame.driveIndex || props.frame.progress >= 1
  if (done) return { x: spot(d.team, d.endBallOn), done }
  // While a drive is being revealed, follow its plays: the ball is at the next snap's spot.
  const p = current.value
  const next = p && p.index < d.lastPlay ? props.result.plays[p.index + 1] : null
  const at = next && next.offense === d.team ? next.ballOn : d.startBallOn
  return { x: spot(d.team, at), done }
}

// Yard lines every 5 yards from each goal, numbered every 10 by distance to the nearer goal.
const lines = computed(() => {
  const out: { x: number; major: boolean; label: string | null }[] = []
  for (let y = 0; y <= props.fieldLength; y += 5) {
    const fromGoal = Math.min(y, props.fieldLength - y)
    out.push({ x: goal.value + y, major: y % 10 === 0 || y === props.fieldLength, label: y % 10 === 0 && fromGoal > 0 ? String(fromGoal) : null })
  }
  return out
})
const midfield = computed(() => goal.value + props.fieldLength / 2)
</script>

<template>
  <div ref="scroller" class="field" :style="{ maxHeight: `${viewport + NUMBERS}px` }" @scroll.passive="onScroll">
    <!-- Yard numbers pinned to the top while the drives scroll beneath -->
    <div class="numbers" :style="{ height: `${NUMBERS}px` }">
      <span v-for="l in lines.filter((x) => x.label)" :key="`n${l.x}`" class="number" :style="{ left: `${pct(l.x)}%` }">{{ l.label }}</span>
    </div>
    <div class="body" :style="{ height: `${height}px` }">
    <svg class="layer" :viewBox="`0 0 ${width} ${height}`" preserveAspectRatio="none" aria-hidden="true">
      <rect x="0" y="0" :width="width" :height="height" class="turf" />
      <rect v-if="endZoneDepth > 0" :x="margin" y="0" :width="endZoneDepth" :height="height" class="endzone home" />
      <rect v-if="endZoneDepth > 0" :x="goal + fieldLength" y="0" :width="endZoneDepth" :height="height" class="endzone away" />
      <line v-for="l in lines" :key="l.x" :x1="l.x" :x2="l.x" y1="0" :y2="height" :class="l.major ? 'yard major' : 'yard'" vector-effect="non-scaling-stroke" />
      <line :x1="midfield" :x2="midfield" y1="0" :y2="height" class="yard mid" vector-effect="non-scaling-stroke" />
      <line :x1="goal" :x2="goal" y1="0" :y2="height" class="goal" vector-effect="non-scaling-stroke" />
      <line :x1="goal + fieldLength" :x2="goal + fieldLength" y1="0" :y2="height" class="goal" vector-effect="non-scaling-stroke" />
      <line
        v-for="v in visible"
        :key="v.index"
        :x1="spot(v.drive.team, v.drive.startBallOn)"
        :x2="endOf(v.index).x"
        :y1="TOP + v.row * ROW + ROW / 2"
        :y2="TOP + v.row * ROW + ROW / 2"
        :class="['drive', v.drive.team === 0 ? 'home' : 'away']"
        vector-effect="non-scaling-stroke"
      />
    </svg>
    <template v-for="v in visible" :key="`b${v.index}`">
      <span
        v-if="endOf(v.index).done"
        class="badge"
        :class="[v.drive.team === 0 ? 'home' : 'away', { score: v.drive.result === 'touchdown' || v.drive.result === 'fieldGoal' }]"
        :style="{ left: `${Math.min(95, Math.max(5, pct(endOf(v.index).x)))}%`, top: `${TOP + v.row * ROW + ROW / 2}px` }"
      >{{ DRIVE_LABEL[v.drive.result] }}</span>
    </template>
    </div>
  </div>
</template>

<style scoped>
.field { position: relative; width: 100%; overflow-x: hidden; overflow-y: auto; border: 1px solid var(--accent); background: #1d6b2a; overscroll-behavior: contain; }
.numbers { position: sticky; top: 0; z-index: 2; background: #1d6b2a; border-bottom: 1px solid rgba(244, 250, 250, 0.25); }
.body { position: relative; transition: height 0.2s ease; }
.layer { position: absolute; inset: 0; width: 100%; height: 100%; }
.turf { fill: #1d6b2a; }
.endzone { fill: #145220; }
.yard { stroke: rgba(244, 250, 250, 0.18); stroke-width: 1; }
.yard.major { stroke: rgba(244, 250, 250, 0.4); }
.yard.mid { stroke: rgba(244, 250, 250, 0.6); }
.goal { stroke: #f4fafa; stroke-width: 2; }
.drive { stroke-width: 2; stroke-linecap: square; }
.drive.home { stroke: var(--team-0, var(--good)); }
.drive.away { stroke: var(--team-1, var(--accent)); }
.number { position: absolute; top: 1px; transform: translateX(-50%); font-size: 8px; opacity: 0.7; pointer-events: none; }
.badge { position: absolute; transform: translate(-50%, -50%); font-size: 9px; font-weight: bold; padding: 1px 4px; border: 1px solid var(--panel); color: var(--panel); white-space: nowrap; z-index: 1; }
.badge.home { background: var(--team-0, var(--good)); }
.badge.away { background: var(--team-1, var(--accent)); }
.badge.score { box-shadow: 0 0 0 1px #f4fafa; }
</style>
