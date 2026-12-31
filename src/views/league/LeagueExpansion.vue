<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import MainScreen from '@/components/layout/MainScreen.vue'
import { usePlayerCardStore } from '@/stores/playerCard'
import { useGameStore } from '@/stores/game'
import { PHASE_TITLES } from '@/types/game'
import { getCity } from '@/data/cities'
import { marketPopulation } from '@/engine/world/fans'
import { teamColorsOf, teamFullName } from '@/engine/league/teamNames'
import { reviewClubs, type Verdict } from '@/engine/relocation/review'
import { expansionBlocked } from '@/engine/expansion/plan'
import { expansionNow } from '@/engine/expansion/protect'
import { positionLabel } from '@/engine/league/positions'
import { compactNumber, formatDate, formatMoney } from '@/utils/format'

// Expansion & Relocation (Jeff, Dec 31), opened from League Finances: every club and whether it is
// in the right place, the owner's first, then those with the best reason to move. Tapping one opens
// its Location screen. Then adding clubs, with this year's new ones and whom they chose.

const router = useRouter()
const game = useGameStore()
const g = computed(() => game.game)
const clock = computed(() => g.value.clock)
const standard = computed(() => !!g.value.options.standardCities)

const WORDS: Record<Verdict, string> = { strong: 'Should move', fair: 'Could move', no: 'Fine as it is' }
const clubs = computed(() =>
  reviewClubs(g.value).map((r) => {
    const c = getCity(r.team.cityId)
    const to = r.verdict === 'strong' && r.best ? getCity(r.best.there.cityId).name : null
    return { id: r.team.id, name: teamFullName(r.team), code: r.team.abbreviation, colors: teamColorsOf(r.team), city: `${c.name}, ${c.state}`, people: compactNumber(marketPopulation(g.value.world, r.team.cityId)), verdict: r.verdict, word: WORDS[r.verdict], to, mine: r.team.id === g.value.userFranchiseId }
  }),
)

// ---- Expansion ----

const card = usePlayerCardStore()
const why = computed(() => expansionBlocked(g.value))
const x = computed(() => expansionNow(g.value))
const canProtect = computed(() => !!x.value?.draft && !x.value.done && clock.value.phase === 'StartOfLeagueYear')
const open = ref<string | null>(null)
const nameOf = (id: string) => g.value.franchises.find((f) => f.id === id)?.name ?? 'another club'
const fresh = computed(() =>
  (x.value?.teamIds ?? []).flatMap((id) => {
    const f = g.value.franchises.find((t) => t.id === id)
    if (!f) return []
    const picks = x.value!.selections.filter((m) => m.teamId === id).flatMap((m) => {
      const p = g.value.players.find((q) => q.id === m.playerId)
      return p ? [{ id: p.id, name: `${p.firstName} ${p.lastName}`, position: positionLabel(g.value, p.position), from: nameOf(m.from), mine: m.from === g.value.userFranchiseId }] : []
    })
    return [{ id, name: teamFullName(f), code: f.abbreviation, colors: teamColorsOf(f), stadium: g.value.finances[id]?.stadium.name, fee: f.joined?.fee ?? 0, picks }]
  }),
)
</script>

<template>
  <MainScreen :title="PHASE_TITLES[clock.phase]" :subtitle="formatDate(clock.date)" show-nav nav-title="Expansion & Relocation">
    <button class="btn small back" @click="router.push({ name: 'league-finances' })">Back to League Finances</button>
    <section class="panel">
      <h2>Expansion</h2>
      <template v-if="fresh.length">
        <p class="note">New this season:</p>
        <ul class="clubs new">
          <li v-for="c in fresh" :key="c.id">
            <button @click="open = open === c.id ? null : c.id">
              <span class="code" :style="{ background: c.colors.primary, color: c.colors.accent, borderColor: c.colors.accent }">{{ c.code }}</span>
              <span class="names"><span>{{ c.name }}</span><small>{{ c.stadium }} · paid {{ formatMoney(c.fee) }}</small></span>
              <span class="verdict">{{ c.picks.length ? `${c.picks.length} drafted` : '' }}</span>
            </button>
            <ul v-if="open === c.id && c.picks.length" class="picks">
              <li v-for="p in c.picks" :key="p.id"><button class="link" :class="{ mine: p.mine }" @click="card.open(p.id, c.picks.map((o) => o.id))">{{ p.name }}</button><small>{{ p.position }} · from {{ p.from }}</small></li>
            </ul>
          </li>
        </ul>
        <button v-if="canProtect" class="btn wide" @click="router.push({ name: 'expansion-protect' })">Your Protected Players</button>
      </template>
      <p v-if="why" class="note">{{ why }}</p>
      <template v-else>
        <p class="note">Add clubs to the league, usually two at a time. You pick the cities; each new owner pays the league a fee and builds his team from there.</p>
        <button class="btn wide" @click="router.push({ name: 'expansion-setup' })">Expand the League…</button>
      </template>
    </section>
    <section class="panel">
      <h2>Relocation</h2>
      <p v-if="standard" class="note">This league plays with standardized city populations. Every city is worth the same, so there is nothing to gain by moving.</p>
      <p v-else class="note">Is every club in the right city? The clubs with the best reason to move come first, after yours. Tap one to see where it could go.{{ clock.phase === 'StartOfLeagueYear' ? '' : ' Clubs can only move at the Start of League Year.' }}</p>
      <ul class="clubs">
        <li v-for="c in clubs" :key="c.id">
          <button @click="router.push({ name: 'location', params: { teamId: c.id } })">
            <span class="code" :style="{ background: c.colors.primary, color: c.colors.accent, borderColor: c.colors.accent }">{{ c.code }}</span>
            <span class="names"><span :class="{ mine: c.mine }">{{ c.name }}</span><small>{{ c.city }} · {{ c.people }} people</small></span>
            <span v-if="!standard" class="verdict" :class="c.verdict">{{ c.word }}<small v-if="c.to">{{ c.to }}?</small></span>
          </button>
        </li>
      </ul>
    </section>
  </MainScreen>
</template>

<style scoped>
.back { justify-self: start; }
.note { margin: 0 0 8px; font-size: 12px; opacity: 0.85; line-height: 1.4; }
.clubs { list-style: none; margin: 0; padding: 0; }
.clubs li { border-top: 1px solid var(--panel-light); }
.clubs button { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 10px; width: 100%; min-height: 52px; padding: 6px 0; background: none; border: 0; color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
.wide { width: 100%; }
.picks { list-style: none; margin: 0 0 8px; padding: 0 0 0 12px; }
.clubs .picks li { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.clubs .picks .link { display: block; width: auto; min-height: 34px; padding: 4px 0; }
.link.mine { color: var(--accent); }
.code { display: inline-grid; place-items: center; min-width: 44px; height: 28px; padding: 0 6px; border: 2px solid; font-weight: bold; letter-spacing: 1px; font-size: 12px; }
.names { display: grid; overflow-wrap: anywhere; }
.names .mine { color: var(--accent); }
small { font-size: 11px; opacity: 0.75; }
.verdict { display: grid; justify-items: end; text-align: right; font-size: 12px; max-width: 110px; }
.verdict.strong { color: var(--bad); font-weight: bold; }
.verdict.fair { color: var(--accent); }
.verdict.no { opacity: 0.7; }
@media (orientation: landscape) and (max-height: 560px) {
  .clubs { columns: 2; column-gap: 24px; }
  .clubs li { break-inside: avoid; }
}
</style>
