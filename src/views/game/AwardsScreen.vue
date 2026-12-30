<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import MainScreen from '@/components/layout/MainScreen.vue'
import PlayerFace from '@/components/players/PlayerFace.vue'
import CoachFace from '@/components/staff/CoachFace.vue'
import { AWARD_ORDER, AWARD_TITLES } from '@/data/awards'
import { positionLabel } from '@/engine/league/positions'
import { teamColorsOf, teamFullName } from '@/engine/league/teamNames'
import { useEmployeeCardStore } from '@/stores/employeeCard'
import { useGameStore } from '@/stores/game'
import { usePlayerCardStore } from '@/stores/playerCard'
import { teamWash } from '@/utils/teamWash'
import type { AllProPick, AllProSlot, AwardWinner } from '@/types/awards'

// Season Awards (Jeff, Dec 29): the league's awards, then the All-Pro teams laid out like a depth
// chart, the first team above the second. A tap opens his card. Opens by itself when the season
// ends; Go To has it afterward, with earlier seasons.

const route = useRoute()
const router = useRouter()
const store = useGameStore()
const playerCard = usePlayerCardStore()
const staffCard = useEmployeeCardStore()
const g = computed(() => store.game)

const seasons = computed(() => [...(g.value.awards ?? [])].reverse())
const year = ref(seasons.value[0]?.year ?? 0)
const awards = computed(() => seasons.value.find((a) => a.year === year.value) ?? seasons.value[0] ?? null)

const teams = computed(() => new Map([...g.value.foldedFranchises, ...g.value.franchises].map((f) => [f.id, f])))
const players = computed(() => new Map(g.value.players.map((p) => [p.id, p])))
const staff = computed(() => new Map([...g.value.coaches, ...g.value.gms].map((c) => [c.id, c])))
const teamName = (id: string) => {
  const f = teams.value.get(id)
  return f ? teamFullName(f) : ''
}
const colorsOf = (id: string) => {
  const f = teams.value.get(id)
  return f ? teamColorsOf(f) : { primary: '#6b7280', accent: '#d1d5db' }
}
const mine = (w: AwardWinner) => w.teamId === g.value.userFranchiseId
const label = (w: AwardWinner) => (w.position ? positionLabel(g.value, w.position) : '')

const league = computed(() => AWARD_ORDER.flatMap((id) => (awards.value?.winners[id] ? [{ id, title: AWARD_TITLES[id], w: awards.value.winners[id]! }] : [])))

type Side = 'off' | 'def' | 'st'
const SIDES: { id: Side; label: string; slots: AllProSlot[] }[] = [
  { id: 'off', label: 'Offense', slots: ['QB', 'RB', 'WR', 'TE', 'OL'] },
  { id: 'def', label: 'Defense', slots: ['DL', 'EDGE', 'LB', 'DB'] },
  { id: 'st', label: 'Special Teams', slots: ['K', 'P', 'RET'] },
]
const side = ref<Side>('off')
watch(awards, (a) => { if (a?.twoWay) side.value = 'off' })
const shown = (list: AllProPick[]) => {
  const slots = SIDES.find((x) => x.id === side.value)!.slots
  return list.filter((p) => slots.includes(p.slot))
}
const squads = computed(() => (awards.value ? [{ title: 'First Team', list: shown(awards.value.first) }, { title: 'Second Team', list: shown(awards.value.second) }].filter((x) => x.list.length) : []))
const slotLabel = (p: AllProPick) => (p.slot === 'RET' ? 'RET' : positionLabel(g.value, p.slot))

// Players and coaches leave the league's lists when they retire; their awards, face and card stay (Jeff, Dec 30).
const former = computed(() => new Map(g.value.retired.map((r) => [r.id, r])))
const isStaff = (id: string) => staff.value.has(id) || (former.value.get(id)?.kind ?? 'player') !== 'player'
const lookOf = (id: string) => players.value.get(id)?.look ?? former.value.get(id)?.look
/** A coach's face ages with him, and stops when he leaves. */
const ageOf = (id: string) => {
  const c = staff.value.get(id)
  const r = former.value.get(id)
  return c ? g.value.clock.leagueYear - c.birthYear : r ? r.retiredYear - r.birthYear : 50
}
const canOpen = (id: string) => players.value.has(id) || staff.value.has(id) || former.value.has(id)
function open(id: string, inOrder: string[] = []) {
  if (isStaff(id)) staffCard.open(id)
  else playerCard.open(id, [...new Set(inOrder)].filter(canOpen))
}
const order = computed(() => squads.value.flatMap((x) => x.list.map((p) => p.id)))

function done() {
  if (route.query.review === '1') void router.push({ name: 'review' })
  else void router.push({ name: 'game' })
}
</script>

<template>
  <MainScreen :title="awards ? `${awards.year} Season Awards` : 'Season Awards'" :subtitle="g.league.name">
    <button class="btn go" @click="done">Close</button>
    <label v-if="seasons.length > 1" class="season">Season
      <select v-model.number="year" class="chip"><option v-for="a in seasons" :key="a.year" :value="a.year">{{ a.year }}</option></select>
    </label>

    <p v-if="!awards" class="note">The first awards come at the end of the season.</p>
    <template v-else>
      <section v-if="league.length" class="panel">
        <h2>League Awards</h2>
        <ul class="list">
          <li v-for="x in league" :key="x.id">
            <button class="winner" :class="{ mine: mine(x.w), lead: x.id === 'mvp' }" :disabled="!canOpen(x.w.id)" :style="teamWash(colorsOf(x.w.teamId))" @click="open(x.w.id)">
              <span class="mug">
                <CoachFace v-if="isStaff(x.w.id)" :person-id="x.w.id" :age="ageOf(x.w.id)" :colors="colorsOf(x.w.teamId)" />
                <PlayerFace v-else :player-id="x.w.id" :colors="colorsOf(x.w.teamId)" :look="lookOf(x.w.id)" />
              </span>
              <span class="who">
                <span class="kicker">{{ x.title }}</span>
                <span class="name">{{ x.w.name }} <span class="pos">{{ label(x.w) }}</span></span>
                <span class="team">{{ teamName(x.w.teamId) }}</span>
                <span v-if="x.w.text" class="why">{{ x.w.text }}</span>
              </span>
            </button>
          </li>
        </ul>
      </section>

      <section v-if="awards.first.length" class="panel">
        <div class="head">
          <h2>All-Pro Team</h2>
          <div v-if="!awards.twoWay" class="sides" role="tablist">
            <button v-for="x in SIDES" :key="x.id" class="chip" role="tab" :class="{ active: side === x.id }" :aria-selected="side === x.id" @click="side = x.id">{{ x.label }}</button>
          </div>
        </div>
        <template v-for="t in squads" :key="t.title">
          <h3>{{ t.title }}</h3>
          <ul class="list">
            <li v-for="p in t.list" :key="`${p.slot}-${p.id}`">
              <button class="winner" :class="{ mine: mine(p) }" :disabled="!canOpen(p.id)" :style="teamWash(colorsOf(p.teamId))" @click="open(p.id, order)">
                <span class="slot">{{ slotLabel(p) }}</span>
                <span class="mug"><PlayerFace :player-id="p.id" :colors="colorsOf(p.teamId)" :look="lookOf(p.id)" /></span>
                <span class="who">
                  <span class="name">{{ p.name }}</span>
                  <span class="team">{{ teamName(p.teamId) }}</span>
                  <span v-if="p.text" class="why">{{ p.text }}</span>
                </span>
              </button>
            </li>
          </ul>
        </template>
      </section>
    </template>
    <button v-if="awards" class="btn go" @click="done">Close</button>
  </MainScreen>
</template>

<style scoped>
.season { font-size: 12px; display: flex; align-items: center; gap: 8px; }
.note { font-size: 13px; }
.chip { background: var(--panel); border: 1px solid var(--panel-light); color: var(--ink); font: inherit; font-size: 12px; padding: 4px 8px; cursor: pointer; color-scheme: dark; }
.chip.active { color: var(--accent); border-color: var(--accent); }
.head { display: grid; gap: 6px; }
.head h2 { margin: 0; }
.sides { display: flex; gap: 6px; flex-wrap: wrap; }
h3 { margin: 14px 0 4px; font-size: 13px; color: var(--accent); }
.list { list-style: none; margin: 0; padding: 0; }
.list li + li { border-top: 1px solid var(--panel-light); }
.winner { display: flex; align-items: center; gap: 10px; width: 100%; padding: 8px 6px; background: none; border: 0; color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
.winner:disabled { cursor: default; }
.slot { flex: none; width: 34px; font-size: 11px; opacity: 0.75; }
/* Lit in his team's color, as on the Leaders screen, so dark hair shows against the black. */
.mug { flex: none; width: 42px; background: radial-gradient(ellipse 120% 110% at 0% 0%, var(--wash-a), var(--wash-b) 40%, var(--wash-c) 75%, transparent); }
.lead .mug { width: 60px; }
.who { flex: 1; display: grid; gap: 1px; min-width: 0; }
.kicker { font-size: 11px; color: var(--accent); }
.name { font-size: 14px; font-weight: bold; }
.lead .name { font-size: 17px; }
/* The owner's own people (Jeff, Dec 29). */
.mine { background: color-mix(in srgb, var(--accent) 14%, transparent); box-shadow: inset 3px 0 0 var(--accent); }
.mine .name { color: var(--accent); }
.pos { font-size: 10px; font-weight: normal; opacity: 0.65; }
.team { font-size: 11px; opacity: 0.75; }
.why { font-size: 12px; line-height: 1.35; }
</style>
