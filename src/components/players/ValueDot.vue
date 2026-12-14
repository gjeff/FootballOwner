<script setup lang="ts">
import { computed } from 'vue'
import type { Evaluator } from '@/types/scouting'
import { EVALUATOR_COLORS } from '@/engine/scouting/rosterView'

// Organizational Value (Player Attributes §8): a numbered dot fixed in the middle of a window
// (±10 around the primary evaluator's score by default; a screen can widen it so every card
// shares one scale that fits all its data), a shaded tail for that evaluator's uncertainty (not a
// confidence interval or a forecast) and colored notches for the others. Arrows mark
// assessments beyond the window.

const props = withDefaults(defineProps<{
  value: number
  spread: number
  others?: { evaluator: Evaluator; value: number }[]
  showSpread?: boolean
  /** Points either side of the dot. */
  half?: number
}>(), { others: () => [], showSpread: true, half: 10 })

const pos = (v: number) => 50 + ((v - props.value) / props.half) * 50
const tail = computed(() => {
  const w = Math.min(50, (props.spread / props.half) * 50)
  return { left: `${50 - w}%`, width: `${2 * w}%` }
})
const notches = computed(() =>
  props.others.map((o) => {
    const p = pos(o.value)
    return { ...o, left: `${Math.min(100, Math.max(0, p))}%`, over: p > 100 ? 'right' : p < 0 ? 'left' : null }
  }),
)
const LABEL: Record<Evaluator, string> = { scout: 'Scouts', gm: 'GM', coach: 'Coach' }
</script>

<template>
  <div class="value" :title="`Value ${value}` + others.map((o) => `, ${LABEL[o.evaluator]} ${o.value}`).join('')">
    <div class="track" />
    <div v-if="showSpread" class="tail" :style="tail" />
    <span
      v-for="n in notches"
      :key="n.evaluator"
      class="notch"
      :class="n.over"
      :style="{ left: n.left, background: n.over ? undefined : EVALUATOR_COLORS[n.evaluator] }"
    >
      <template v-if="n.over === 'right'">›</template>
      <template v-else-if="n.over === 'left'">‹</template>
    </span>
    <span class="dot">{{ value }}</span>
  </div>
</template>

<style scoped>
.value { position: relative; height: 22px; min-width: 64px; }
.track { position: absolute; left: 0; right: 0; top: 10px; height: 2px; background: var(--panel-light); }
.tail { position: absolute; top: 6px; height: 10px; background: color-mix(in srgb, var(--accent) 30%, transparent); }
.notch { position: absolute; top: 3px; width: 3px; height: 16px; transform: translateX(-50%); font-size: 11px; line-height: 16px; }
.notch.right, .notch.left { background: none; color: var(--ink); width: auto; }
.dot {
  position: absolute; left: 50%; top: 0; transform: translateX(-50%);
  min-width: 22px; height: 22px; border-radius: 11px; padding: 0 3px; box-sizing: border-box;
  /* See-through, so the other evaluators' notches show beneath it */
  background: color-mix(in srgb, var(--accent) 60%, transparent); color: var(--panel, #111); font-size: 11px; line-height: 22px; text-align: center; font-weight: bold;
}
</style>
