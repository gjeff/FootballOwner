<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import MainScreen from '@/components/layout/MainScreen.vue'
import ValueDot from '@/components/players/ValueDot.vue'
import { usePlayerCardStore } from '@/stores/playerCard'
import { useGameStore } from '@/stores/game'
import { expansionNow, exposed, suggestedList } from '@/engine/expansion/protect'
import { playerRow, rosterRows } from '@/engine/scouting/rosterView'
import { coversYear } from '@/engine/acquisition/contracts'
import { formatSalary } from '@/utils/format'

// The owner's list for the Expansion Draft (Jeff, Dec 31): the players the new clubs can't have. It
// opens on his GM's list; he changes what he likes and hands it in.

const router = useRouter()
const store = useGameStore()
const card = usePlayerCardStore()
const g = computed(() => store.game)
const me = computed(() => g.value.userFranchiseId)
const x = computed(() => expansionNow(g.value))
const open = computed(() => !!x.value?.draft && !x.value.done && g.value.clock.phase === 'StartOfLeagueYear')
const most = computed(() => x.value?.draft?.protect ?? 0)

const gm = computed(() => (open.value ? suggestedList(g.value, me.value, most.value) : []))
const kept = ref<Set<string>>(new Set(x.value?.protected ?? gm.value))
const rows = computed(() => {
  const starters = new Set((['off', 'def', 'st'] as const).flatMap((side) => rosterRows(g.value, me.value, 'coach', side)).filter((r) => r.starter).map((r) => r.id))
  const order = Object.keys(g.value.league.universe.roster)
  return exposed(g.value, me.value).map((p) => ({ ...playerRow(g.value, me.value, p), starts: starters.has(p.id), pay: coversYear(p.contract, g.value.clock.leagueYear) ? `${formatSalary(p.contract!.salary)} through ${p.contract!.endYear}` : 'Contract up' }))
    .sort((a, b) => order.indexOf(a.position) - order.indexOf(b.position) || b.value - a.value)
})
const left = computed(() => most.value - kept.value.size)
function toggle(id: string) {
  const next = new Set(kept.value)
  if (!next.delete(id) && left.value > 0) next.add(id)
  kept.value = next
}
const isGms = computed(() => kept.value.size === gm.value.length && gm.value.every((id) => kept.value.has(id)))
async function done() {
  await store.protectRoster([...kept.value])
  await router.push({ name: 'game' })
}
</script>

<template>
  <MainScreen title="Expansion Draft" subtitle="Your Protected Players">
    <section v-if="!open" class="panel"><p class="note">There is no list to make right now.</p><button class="btn small" @click="router.back()">Back</button></section>
    <template v-else>
      <section class="panel head">
        <p class="note">The new clubs can choose from the players you don't protect. You can lose {{ x!.draft!.lose }} at most, and after each one you protect {{ x!.draft!.more }} more. Players who are already free to leave aren't listed. This is your GM's list to start with.</p>
        <button class="btn small" :disabled="isGms" @click="kept = new Set(gm)">Use My GM's List</button>
      </section>
      <section class="panel">
        <ul class="list">
          <li v-for="(r, i) in rows" :key="r.id" :class="{ first: i > 0 && rows[i - 1]!.position !== r.position }">
            <label class="keep"><input type="checkbox" :checked="kept.has(r.id)" :disabled="!kept.has(r.id) && left <= 0" :aria-label="`Protect ${r.name}`" @change="toggle(r.id)" /></label>
            <button class="who" @click="card.open(r.id, rows.map((o) => o.id))">
              <span class="name">{{ r.name }}<em v-if="gm.includes(r.id)">GM</em></span>
              <small>{{ r.positionLabel }} · {{ r.age }}{{ r.starts ? ' · Starter' : '' }} · {{ r.pay }}</small>
            </button>
            <ValueDot :value="r.value" :spread="r.spread" :others="r.others" :show-spread="false" />
          </li>
        </ul>
      </section>
    </template>
    <template v-if="open" #bar>
      <div class="tally">
        <strong :class="{ full: !left }">{{ kept.size }} of {{ most }} protected</strong>
        <button class="btn go" :disabled="store.busy" @click="done">Done</button>
      </div>
    </template>
  </MainScreen>
</template>

<style scoped>
.note { margin: 4px 0 8px; font-size: 12px; opacity: 0.85; line-height: 1.4; }
.tally { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; max-width: 1100px; margin: 0 auto; padding: 0 12px; }
.tally .full { color: var(--accent); }
.tally .btn { min-width: 110px; }
.list { list-style: none; margin: 0; padding: 0; }
.list li { display: grid; grid-template-columns: auto minmax(0, 1fr) 72px; gap: 8px; align-items: center; border-top: 1px solid var(--panel-light); }
.list li:first-child { border-top: 0; }
.list li.first { border-top: 2px solid var(--accent); }
.keep { display: grid; place-items: center; width: 40px; height: 48px; cursor: pointer; }
.keep input { width: 22px; height: 22px; accent-color: var(--good); }
.who { min-width: 0; padding: 6px 0; border: 0; background: none; color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
.name { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.name em { margin-left: 6px; padding: 0 4px; border: 1px solid #f472b6; color: #f472b6; font-size: 10px; font-style: normal; }
.who small { display: block; font-size: 11px; opacity: 0.75; }
@media (orientation: landscape) and (max-height: 560px) {
  .list { columns: 2; column-gap: 24px; }
  .list li { break-inside: avoid; }
}
</style>
