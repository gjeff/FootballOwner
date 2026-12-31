<script setup lang="ts">
import { computed } from 'vue'
import { injuryPhrase, weeksOut } from '@/engine/players/injuries'
import type { BoxPlayer } from '@/components/game/GameBoxScore.vue'
import type { GameResult } from '@/engine/sim/types'
import { useGameStore } from '@/stores/game'
import { usePlayerCardStore } from '@/stores/playerCard'

// Everyone on the shown team who was hurt in a finished game (Jeff, Dec 30), scrapes included.
const props = defineProps<{ result: GameResult; team: 0 | 1; players: BoxPlayer[]; name: string }>()
const store = useGameStore()
const card = usePlayerCardStore()
const date = computed(() => store.game.season?.games.find((x) => x.id === props.result.gameId)?.date ?? store.game.clock.date)
const rows = computed(() => {
  const id = props.team === 1 ? props.result.awayId : props.result.homeId
  const people = new Map(store.game.players.map((p) => [p.id, p.position]))
  return props.result.injuries.filter((i) => i.teamId === id && !i.catastrophic).sort((a, b) => b.days - a.days).flatMap((i) => {
    const p = props.players.find((x) => x.id === i.playerId)
    return p ? [{ id: i.playerId, name: p.name, position: p.position, what: injuryPhrase(i.playerId, date.value, i.days, people.get(i.playerId)), out: i.days < 7 ? 'Should be ready next week' : `Out ${weeksOut(i.days)}`, long: i.days >= 7 }] : []
  })
})
</script>

<template>
  <section v-if="rows.length" class="panel">
    <h2>{{ name }} Injury Report</h2>
    <ul>
      <li v-for="r in rows" :key="r.id">
        <span class="mark" :class="{ long: r.long }" aria-hidden="true">✚</span>
        <span><button @click="card.open(r.id)">{{ r.name }}</button> <small>{{ r.position }}</small> {{ r.what }}. <span :class="{ long: r.long }">{{ r.out }}.</span></span>
      </li>
    </ul>
  </section>
</template>

<style scoped>
ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; font-size: 12px; line-height: 1.4; }
li { display: grid; grid-template-columns: 14px 1fr; gap: 6px; }
button { font: inherit; font-weight: bold; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; text-decoration: underline dotted; text-underline-offset: 2px; }
small { opacity: 0.65; }
.mark { opacity: 0.6; }
.long { color: var(--bad); opacity: 1; }
</style>
