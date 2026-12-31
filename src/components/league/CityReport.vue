<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import ComboBox from '@/components/ui/ComboBox.vue'
import { useGameStore } from '@/stores/game'
import { getCity } from '@/data/cities'
import { marketPopulation } from '@/engine/world/fans'
import { clubName, type Reasons } from '@/engine/relocation/review'
import { searchCities } from '@/engine/relocation/map'
import type { Growth, Place } from '@/engine/relocation/places'
import { compactNumber, formatNumber, formatPercent } from '@/utils/format'

// Everything about one city at a time, as an owner would want it (Jeff, Dec 31): who lives there,
// the clubs around, what it costs, for and against, and a recommendation. Shared by Relocation and
// Expansion. The slot holds what can be done about it.

const props = defineProps<{ cityId: string; note?: string; place: Place | null; details: { label: string; value: string; line?: string }[]; reasons: Reasons }>()
const emit = defineEmits<{ find: [id: string] }>()
const g = computed(() => useGameStore().game)
const city = computed(() => getCity(props.cityId))

const searching = ref(false)
const search = ref<HTMLElement | null>(null)
const cities = computed(() => searchCities(g.value).map((c) => ({ ...c, description: `${compactNumber(marketPopulation(g.value.world, c.value))} in the area` })))
function startSearch() {
  searching.value = true
  void nextTick(() => search.value?.querySelector('input')?.focus())
}
function found(id: string) {
  searching.value = false
  emit('find', id)
}

const grew = (x: Growth) => `${x.added >= 0 ? '+' : '-'}${compactNumber(Math.abs(x.added))} (${x.added >= 0 ? '+' : '-'}${formatPercent(Math.abs(x.pct))})`
const fans = (n: number, pct: number) => `${compactNumber(n)} (${formatPercent(pct)})`
const clubsHere = computed(() => {
  const p = props.place
  if (!p) return ''
  const near = [...p.here, ...p.inMarket]
  return near.length ? near.map((c) => clubName(c.team).trim()).join(', ') : p.nearest ? `None. Nearest: ${clubName(p.nearest.team).trim()}, ${formatNumber(Math.round(p.nearest.miles / 10) * 10)} miles` : 'None'
})
</script>

<template>
  <section class="panel">
    <header class="city">
      <div v-if="searching" ref="search" class="search"><ComboBox :options="cities" placeholder="Find a city" @select="found" /></div>
      <h2 v-else>{{ city.name }}, {{ city.state }}<small>{{ note }}</small></h2>
      <button v-if="!searching" class="icon" aria-label="Find a city" @click="startSearch">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><circle cx="10" cy="10" r="6.5" /><path d="M15 15l6 6" /></svg>
      </button>
      <button v-else class="btn small" @click="searching = false">Cancel</button>
    </header>

    <table v-if="place" class="facts">
      <thead><tr><th /><th>City</th><th>Whole area</th></tr></thead>
      <tbody>
        <tr><th>People</th><td>{{ compactNumber(place.city.now) }}</td><td>{{ compactNumber(place.market.now) }}</td></tr>
        <tr><th>Last 10 years</th><td :class="place.city.added < 0 ? 'bad' : ''">{{ grew(place.city) }}</td><td :class="place.market.added < 0 ? 'bad' : ''">{{ grew(place.market) }}</td></tr>
        <tr><th>Football fans</th><td>{{ fans(place.football.city, place.football.cityPct) }}</td><td>{{ fans(place.football.market, place.football.marketPct) }}</td></tr>
      </tbody>
    </table>
    <ul class="details">
      <li v-if="place"><span>Other clubs in the area</span><span>{{ clubsHere }}</span></li>
      <li v-for="d in details" :key="d.label"><span>{{ d.label }}</span><span>{{ d.value }}<small v-if="d.line">{{ d.line }}</small></span></li>
    </ul>

    <template v-if="reasons.pros.length"><h3>Pros</h3><ul class="points good"><li v-for="t in reasons.pros" :key="t">{{ t }}</li></ul></template>
    <template v-if="reasons.cons.length"><h3>Cons</h3><ul class="points bad"><li v-for="t in reasons.cons" :key="t">{{ t }}</li></ul></template>
    <h3>Overall recommendation</h3>
    <p class="verdict" :class="reasons.tone">{{ reasons.verdict }}</p>
    <slot />
  </section>
</template>

<style scoped>
.details li { gap: 10px; }
.city { display: flex; align-items: center; gap: 8px; min-height: 44px; }
.city h2 { flex: 1; min-width: 0; margin: 0; font-size: 18px; text-transform: none; }
.city h2 small { display: block; font-size: 11px; color: var(--ink); opacity: 0.7; font-weight: normal; }
.search { flex: 1; min-width: 0; }
.icon { display: grid; place-items: center; width: 40px; height: 40px; border: 1px solid var(--panel-light); background: none; color: var(--accent); cursor: pointer; }
.facts { width: 100%; border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; margin: 6px 0 4px; }
.facts th { text-align: left; font-weight: normal; padding: 5px 0; }
.facts thead th { font-size: 11px; text-transform: uppercase; opacity: 0.7; text-align: right; padding: 2px 0; }
.facts td { text-align: right; padding: 5px 0 5px 8px; }
.facts tbody tr { border-top: 1px solid var(--panel-light); }
.details span:last-child { text-align: right; }
.details small { display: block; opacity: 0.75; font-size: 11px; }
h3 { margin: 12px 0 4px; font-size: 12px; text-transform: uppercase; color: var(--accent); }
.points { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; font-size: 13px; line-height: 1.4; }
.points li { position: relative; padding-left: 18px; }
.points li::before { position: absolute; left: 2px; font-weight: bold; }
.points.good li::before { content: '+'; color: var(--good); }
.points.bad li::before { content: '−'; color: var(--bad); }
.bad { color: var(--bad); }
.points.bad { color: inherit; }
.verdict { margin: 0; padding: 8px 10px; border-left: 4px solid var(--accent); background: var(--shadow); line-height: 1.4; }
.verdict.good { border-color: var(--good); }
.verdict.bad { border-color: var(--bad); color: inherit; }
</style>
