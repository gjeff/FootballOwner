<script setup lang="ts">
import type { BracketGame, BracketSlot } from '@/engine/season/bracketView'

// One matchup in the playoff picture: two spots, the better seed on top.
defineProps<{
  slots: BracketSlot[]
  /** The rest, for a team with no first-round game. */
  bye?: boolean
  teams: Map<string, { name: string; color: string; record: string }>
  mine: string
  played?: BracketGame['played']
}>()
</script>

<template>
  <div class="match">
    <div v-for="(x, i) in slots" :key="i" class="spot" :class="{ mine: x.teamId === mine, out: played && !x.won }" :style="{ borderLeftColor: x.teamId ? teams.get(x.teamId)?.color : undefined }">
      <span class="seed">{{ x.teamId || !x.seed ? x.seed : '' }}</span>
      <template v-if="x.teamId">
        <span class="name">{{ teams.get(x.teamId)?.name }}</span>
        <span class="end" :class="{ score: x.score !== null }">{{ x.score ?? teams.get(x.teamId)?.record }}</span>
      </template>
      <span v-else class="name open">{{ x.label }}</span>
    </div>
    <div v-if="bye" class="bye">First-round bye</div>
  </div>
</template>

<style scoped>
.match { border: 1px solid var(--panel-light); font-size: 12px; }
.spot { display: grid; grid-template-columns: 18px minmax(0, 1fr) auto; gap: 4px; align-items: center; min-height: 26px; padding: 0 6px 0 4px; border-left: 4px solid var(--panel-light); }
.spot + .spot { border-top: 1px solid var(--panel-light); }
.seed { color: var(--accent); text-align: right; font-variant-numeric: tabular-nums; }
.name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.open { grid-column: 2 / -1; opacity: 0.7; }
.end { font-size: 11px; opacity: 0.75; font-variant-numeric: tabular-nums; }
.score { font-size: 13px; font-weight: bold; opacity: 1; }
.mine { background: color-mix(in srgb, var(--accent) 14%, transparent); }
.mine .name { color: var(--accent); font-weight: bold; }
.out { opacity: 0.55; }
.bye { padding: 2px 6px; border-top: 1px solid var(--panel-light); font-size: 11px; opacity: 0.7; }
</style>
