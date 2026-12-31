<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import MainScreen from '@/components/layout/MainScreen.vue'
import { useGameStore } from '@/stores/game'
import { PHASE_TITLES } from '@/types/game'
import { getCity } from '@/data/cities'
import { marketPopulation } from '@/engine/world/fans'
import { teamColorsOf, teamFullName } from '@/engine/league/teamNames'
import { reviewClubs, type Verdict } from '@/engine/relocation/review'
import { compactNumber, formatDate } from '@/utils/format'

// Expansion & Relocation (Jeff, Dec 31), opened from League Finances: every club and whether it is
// in the right place, the owner's first, then those with the best reason to move. Tapping one opens
// its Location screen. Adding clubs comes next and will use the same map and city pages.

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
</script>

<template>
  <MainScreen :title="PHASE_TITLES[clock.phase]" :subtitle="formatDate(clock.date)" show-nav nav-title="Expansion & Relocation">
    <button class="btn small back" @click="router.push({ name: 'league-finances' })">Back to League Finances</button>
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
    <section class="panel">
      <h2>Expansion</h2>
      <p class="note">Adding new clubs isn't built yet. It will use the same map and city pages.</p>
    </section>
  </MainScreen>
</template>

<style scoped>
.back { justify-self: start; }
.note { margin: 0 0 8px; font-size: 12px; opacity: 0.85; line-height: 1.4; }
.clubs { list-style: none; margin: 0; padding: 0; }
.clubs li { border-top: 1px solid var(--panel-light); }
.clubs button { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 10px; width: 100%; min-height: 52px; padding: 6px 0; background: none; border: 0; color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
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
