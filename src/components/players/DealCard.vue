<script setup lang="ts">
import type { DealView } from '@/engine/acquisition/view'
import { EVALUATOR_COLORS, EVALUATOR_LABELS } from '@/engine/scouting/rosterView'
import { usePlayerCardStore } from '@/stores/playerCard'
import { useRosterPreviewStore } from '@/stores/rosterPreview'
import { computed } from 'vue'

// One trade, signing or extension as the owner sees it (Player Acquisition §7): what goes, what
// comes, the terms, and his GM's pros and cons. Player names open the Player Card.

const props = defineProps<{ deal: DealView; action: string; busy?: boolean }>()
const emit = defineEmits<{ choose: [] }>()
const card = usePlayerCardStore()
const preview = useRosterPreviewStore()
/** Who comes and goes, for the Before/After roster; none for an extension or picks alone. */
const moves = computed(() => {
  const ids = (items: DealView['get']) => items.filter((i) => i.row).map((i) => i.id)
  const incoming = props.deal.kind === 'extend' ? [] : ids(props.deal.get)
  const outgoing = ids(props.deal.give)
  return incoming.length + outgoing.length ? { title: props.deal.title, incoming, outgoing } : null
})
</script>

<template>
  <article class="deal">
    <div class="head">
      <span class="title">{{ deal.title }}</span>
      <button class="btn" :disabled="busy" @click="emit('choose')">{{ action }}</button>
    </div>
    <div v-if="deal.give.length || deal.kind === 'trade'" class="sides">
      <div>
        <span class="label">You give</span>
        <ul>
          <li v-for="i in deal.give" :key="i.id">
            <button v-if="i.row" class="name" @click="card.open(i.id)">{{ i.label }}</button>
            <span v-else>{{ i.label }}</span>
            <span v-if="i.row" class="sub">{{ i.row.positionLabel }} · {{ i.row.age }} · {{ i.sub }}</span>
          </li>
        </ul>
      </div>
      <div>
        <span class="label">You get</span>
        <ul>
          <li v-for="i in deal.get" :key="i.id">
            <button v-if="i.row" class="name" @click="card.open(i.id)">{{ i.label }}</button>
            <span v-else>{{ i.label }}</span>
            <span v-if="i.row" class="sub">{{ i.row.positionLabel }} · {{ i.row.age }} · {{ i.sub }}</span>
          </li>
        </ul>
      </div>
    </div>
    <ul v-else class="single">
      <li v-for="i in deal.get" :key="i.id">
        <button v-if="i.row" class="name" @click="card.open(i.id)">{{ i.label }}</button>
        <span v-if="i.row" class="sub">{{ i.row.positionLabel }} · age {{ i.row.age }} · {{ i.sub }}</span>
      </li>
    </ul>
    <p v-if="deal.terms" class="terms">{{ deal.terms }}</p>
    <div class="badges">
      <span v-if="deal.recommended" class="badge suggest">GM recommends</span>
      <span v-for="x in deal.pros" :key="x" class="badge pro">{{ x }}</span>
      <span v-for="x in deal.cons" :key="x" class="badge con">{{ x }}</span>
    </div>
    <ul v-if="deal.voices?.length" class="voices">
      <li v-for="v in deal.voices" :key="v.who" :class="v.tone"><span class="who" :style="{ color: EVALUATOR_COLORS[v.who] }">{{ EVALUATOR_LABELS[v.who] }}</span><span>{{ v.text }}</span></li>
    </ul>
    <button v-if="moves" class="btn small look" @click="preview.open(moves)">See Your Roster</button>
  </article>
</template>

<style scoped>
.deal { border-bottom: 1px solid var(--panel-light); padding: 10px 0; display: grid; gap: 6px; }
.head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.title { font-size: 14px; }
.sides { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.label { font-size: 11px; opacity: 0.7; }
ul { list-style: none; margin: 2px 0 0; padding: 0; display: grid; gap: 4px; }
li { display: grid; font-size: 12px; }
.name { font: inherit; color: var(--accent); background: none; border: 0; padding: 0; cursor: pointer; text-align: left; }
.sub { font-size: 11px; opacity: 0.8; }
.terms { margin: 0; font-size: 12px; }
.voices li { display: grid; grid-template-columns: 52px 1fr; gap: 6px; line-height: 1.35; }
.voices .who { font-weight: bold; }
.voices .no { font-weight: bold; color: var(--bad); }
.look { justify-self: start; }
.badges { display: flex; flex-wrap: wrap; gap: 6px; }
.badge { font-size: 11px; padding: 1px 6px; border: 1px solid var(--panel-light); opacity: 0.9; }
.badge.suggest { border-color: var(--accent); color: var(--accent); }
.badge.pro { border-color: var(--chart-3); color: var(--chart-3); }
.badge.con { border-color: var(--bad); color: var(--bad); }
</style>
