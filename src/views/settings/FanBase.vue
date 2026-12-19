<script setup lang="ts">
import { computed } from 'vue'
import { useGameStore } from '@/stores/game'
import PopulationBar from '@/components/charts/PopulationBar.vue'
import StackedTrendChart, { type StackedBand } from '@/components/charts/StackedTrendChart.vue'
import { getCity } from '@/data/cities'
import { MARKET_AREA } from '@/data/economy'
import { franchiseAudience } from '@/engine/world/popularity'
import { fanHistory } from '@/engine/world/fans'
import { formatNumber } from '@/utils/format'

// The franchise's fan base (moved from Franchise Finances to Team Settings, Jeff Dec 14): who
// follows the team today, area by area, and how that has grown over the last 20 years.

const game = useGameStore()

const team = computed(() => {
  const s = game.state
  return s?.franchises.find((t) => t.id === s.userFranchiseId) ?? null
})

// ---- Today: casual and die-hard fans from the world's demographics ----

const fanBars = computed(() => {
  const s = game.state
  const t = team.value
  if (!s || !t) return []
  const a = franchiseAudience(s.world, s.franchises, t)
  const city = s.world.cities[t.cityId]
  const nation = city ? s.world.nations[city.nationId] : undefined
  const name = getCity(t.cityId).name
  // Metro = the home county; market = every other county within reach (Jeff, Dec 19).
  const home = city ? s.world.counties[city.metro]?.name : undefined
  const levels = [
    { key: 'metro', title: home && !s.world.standard ? `${name} metro (${home})` : `${name} metro` },
    { key: 'market', title: s.world.standard ? `Rest of the ${name} market` : `Rest of the ${name} market (within ${MARKET_AREA.radiusMiles} miles)` },
    { key: 'national', title: `Rest of ${nation?.name ?? 'the nation'}` },
  ] as const
  return levels.map(({ key, title }) => {
    const x = a[key]
    return {
      key,
      title,
      population: x.population,
      // Inclusive, each part of the one before: our casual band is our fans less die-hards.
      levels: [
        { label: 'Sports fans', value: x.sports },
        { label: 'Football fans', value: x.football },
        { label: 'League fans', value: x.league },
        { label: 'Casual fans', value: x.casual + x.dieHard, count: x.casual },
        { label: 'Die-hard fans', value: x.dieHard },
      ],
      casual: x.casual,
      dieHard: x.dieHard,
      notes: [
        { label: 'All our fans', value: x.casual + x.dieHard },
        { label: 'League fans with no team', value: x.unaffiliated },
        { label: 'Fans of other teams', value: Math.max(0, x.league - x.unaffiliated - x.casual - x.dieHard) },
      ],
    }
  })
})
const fanTotals = computed(() => fanBars.value.reduce((t, b) => ({ casual: t.casual + b.casual, dieHard: t.dieHard + b.dieHard }), { casual: 0, dieHard: 0 }))

// ---- Over time: one stacked chart, an area per place, die-hards solid and casual fans lighter ----

const history = computed(() => {
  const s = game.state
  const t = team.value
  return s && t ? fanHistory(s.world, t, s.clock.leagueYear, 20) : []
})
const METRO = 'var(--chart-1)'
const MARKET = 'var(--chart-2)'
const ELSEWHERE = 'var(--chart-4)'
const light = (c: string) => `color-mix(in srgb, ${c} 45%, var(--panel))`
const bands = computed<StackedBand[]>(() => {
  const h = history.value
  const v = (f: (p: (typeof h)[number]) => number) => h.map(f)
  return [
    { label: 'Metro die-hard', color: METRO, values: v((p) => p.counts.metro.dieHard) },
    { label: 'Metro casual', color: light(METRO), values: v((p) => p.counts.metro.casual) },
    { label: 'Market die-hard', color: MARKET, values: v((p) => p.counts.market.dieHard) },
    { label: 'Market casual', color: light(MARKET), values: v((p) => p.counts.market.casual) },
    { label: 'Elsewhere', color: ELSEWHERE, values: v((p) => p.counts.national.dieHard + p.counts.national.casual) },
  ]
})
</script>

<template>
  <ul class="details">
    <li><span>Casual fans</span><span>{{ formatNumber(fanTotals.casual) }}</span></li>
    <li><span>Die-hard fans</span><span>{{ formatNumber(fanTotals.dieHard) }}</span></li>
  </ul>
  <h3 class="sub-head">Fans over time</h3>
  <StackedTrendChart v-if="history.length > 1" :years="history.map((p) => p.year)" :bands="bands" :format="formatNumber" />
  <p v-else class="hint">The chart fills in as the seasons go by.</p>
  <h3 class="sub-head">Today</h3>
  <PopulationBar v-for="b in fanBars" :key="b.key" :title="b.title" :population="b.population" remainder="Not sports fans" :levels="b.levels" :notes="b.notes" />
  <p class="hint">
    Tap a bar or a year for the numbers. Fans come from league fans with no team yet, which every franchise nearby competes for.
    Winning, marketing, media exposure, the stadium and famous players attract them; die-hards build slowly with sustained success
    and stay through the bad years.
  </p>
</template>

<style scoped>
.hint { margin: 8px 0 0; font-size: 12px; opacity: 0.7; line-height: 1.4; }
.sub-head { margin: 12px 0 6px; font-size: 12px; text-transform: uppercase; color: var(--accent); }
</style>
