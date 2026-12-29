<script setup lang="ts">
import { computed } from 'vue'
import PlayerFace from '@/components/players/PlayerFace.vue'
import { teamColorsOf, teamNickname } from '@/engine/league/teamNames'
import type { PlayersOfGame } from '@/engine/season/playersOfGame'
import { useGameStore } from '@/stores/game'
import { usePlayerCardStore } from '@/stores/playerCard'
import { teamWash } from '@/utils/teamWash'

// A team's players of the game (Jeff, Dec 28): the overall choice with his face, then the best
// on each side of the ball. The one he already is isn't repeated. A tap opens his Player Card.

const props = defineProps<{ players: PlayersOfGame }>()
const store = useGameStore()
const card = usePlayerCardStore()

const team = computed(() => {
  const s = store.game
  return s.franchises.find((x) => x.id === props.players.teamId) ?? s.foldedFranchises.find((x) => x.id === props.players.teamId)
})
const colors = computed(() => (team.value ? teamColorsOf(team.value) : { primary: '#38b764', accent: '#ffffff' }))
/** Whose player he is, so it doesn't read as the best of both teams (Jeff, Dec 28). */
const title = computed(() => `${team.value ? `${teamNickname(team.value)} ` : ''}Player of the Game`)
const units = computed(() => {
  const { overall, offense, defense } = props.players
  return [
    { label: 'Offense', p: offense },
    { label: 'Defense', p: defense },
  ].filter((u) => u.p.id !== overall.id)
})
</script>

<template>
  <div class="stars" :style="teamWash(colors)">
    <button class="star lead" @click="card.open(players.overall.id)">
      <span class="mug"><PlayerFace :player-id="players.overall.id" :colors="colors" :look="players.overall.look" /></span>
      <span class="who">
        <span class="kicker">★ {{ title }}</span>
        <span class="name">{{ players.overall.name }} <span class="pos">{{ players.overall.position }}</span></span>
        <span class="did">{{ players.overall.text }}</span>
        <span v-if="players.overall.times > 1" class="times">{{ players.overall.times }} times this season</span>
      </span>
    </button>
    <button v-for="u in units" :key="u.label" class="star" @click="card.open(u.p.id)">
      <span class="mug small"><PlayerFace :player-id="u.p.id" :colors="colors" :look="u.p.look" /></span>
      <span class="who">
        <span class="kicker">{{ u.label }}</span>
        <span class="name">{{ u.p.name }} <span class="pos">{{ u.p.position }}</span></span>
        <span class="did">{{ u.p.text }}</span>
      </span>
    </button>
  </div>
</template>

<style scoped>
.stars { display: grid; gap: 8px; }
.star { display: flex; align-items: center; gap: 10px; width: 100%; padding: 0; background: none; border: 0; color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
/* Not `face`: that is PlayerFace's own class, and these rules would reach it. */
/* Lit in the team's color, as on the Leaders and Awards screens (Jeff, Dec 29). */
.mug { flex: none; width: 48px; background: radial-gradient(ellipse 120% 110% at 0% 0%, var(--wash-a), var(--wash-b) 40%, var(--wash-c) 75%, transparent); }
.mug.small { width: 28px; margin: 0 10px; }
.who { display: grid; gap: 1px; min-width: 0; }
.kicker { font-size: 11px; color: var(--accent); }
.name { font-size: 13px; font-weight: bold; }
.lead .name { font-size: 16px; }
.pos { font-size: 10px; font-weight: normal; opacity: 0.65; }
.did { font-size: 12px; line-height: 1.35; }
.times { font-size: 11px; opacity: 0.75; }
</style>
