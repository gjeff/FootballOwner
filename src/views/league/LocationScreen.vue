<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import MainScreen from '@/components/layout/MainScreen.vue'
import ComboBox from '@/components/ui/ComboBox.vue'
import UsMap from '@/components/league/UsMap.vue'
import MoveDialog from '@/components/league/MoveDialog.vue'
import { useGameStore } from '@/stores/game'
import { getCity } from '@/data/cities'
import { marketPopulation } from '@/engine/world/fans'
import { teamFullName, teamNickname } from '@/engine/league/teamNames'
import { clubName, homeProspect, homeReasons, moveCase, moveReasons, nationNow, suggestedCities, type Grade } from '@/engine/relocation/review'
import { lastMove, moveBlocked, moveVenues } from '@/engine/relocation/move'
import { mapDots, mapMarkers, searchCities } from '@/engine/relocation/map'
import type { Growth } from '@/engine/relocation/places'
import { compactNumber, formatMoney, formatNumber, formatPercent } from '@/utils/format'

// One club's Location (Jeff, Dec 31): the country with its city lit up, layers to lay over it, and
// under the map everything about one city at a time: the club's own to begin with, then whichever
// suggested or searched city is picked.

const route = useRoute()
const router = useRouter()
const game = useGameStore()
const g = computed(() => game.game)
const team = computed(() => g.value.franchises.find((f) => f.id === route.params.teamId) ?? game.userFranchise)
const mine = computed(() => team.value.id === g.value.userFranchiseId)
const standard = computed(() => !!g.value.options.standardCities)

const picked = ref<string | null>(null)
const searching = ref(false)
const sameCity = (a: string, b: string) => g.value.world.cities[a]?.metro === g.value.world.cities[b]?.metro
const map = ref<InstanceType<typeof UsMap> | null>(null)
function pick(id: string, look = false) {
  searching.value = false
  picked.value = sameCity(id, team.value.cityId) ? null : id
  if (look) void nextTick(() => map.value?.show(picked.value ?? team.value.cityId))
}
watch(() => [route.params.teamId, route.query.city] as const, ([, city]) => { picked.value = null; if (typeof city === 'string' && g.value.world.cities[city]) pick(city) }, { immediate: true })

// ---- The map ----

type Layer = 'people' | 'football'
const layer = ref<Layer | null>('people')
const toggle = (l: Layer) => (layer.value = layer.value === l ? null : l)
const suggesting = ref(true)
const nation = computed(() => nationNow(g.value))
const suggestions = computed(() => suggestedCities(g.value, team.value.id))
const dots = computed(() => mapDots(g.value))
const markers = computed(() => mapMarkers(g.value, team.value.id, suggesting.value ? suggestions.value.map((c) => c.there.cityId) : [], picked.value))
const TAGS: Record<Grade, string> = { great: 'Great move', good: 'Good move', fair: 'Worth a look', close: 'Close call', no: 'Not now', never: 'No' }
const worthIt = computed(() => suggestions.value.some((c) => c.verdict !== 'no'))

// ---- The city ----

const cityId = computed(() => picked.value ?? team.value.cityId)
const city = computed(() => getCity(cityId.value))
const home = computed(() => (standard.value ? null : homeProspect(g.value, team.value.id)))
const chosen = computed(() => (picked.value && !standard.value ? moveCase(g.value, team.value.id, picked.value) : null))
const place = computed(() => (chosen.value?.there ?? home.value)?.place ?? null)
const reasons = computed(() => (chosen.value ? moveReasons(g.value, chosen.value) : homeReasons(g.value, team.value.id)))

const search = ref<HTMLElement | null>(null)
const cities = computed(() => searchCities(g.value).map((c) => ({ ...c, description: `${compactNumber(marketPopulation(g.value.world, c.value))} in the area` })))
function startSearch() {
  searching.value = true
  void nextTick(() => search.value?.querySelector('input')?.focus())
}

const grew = (x: Growth) => `${x.added >= 0 ? '+' : '-'}${compactNumber(Math.abs(x.added))} (${x.added >= 0 ? '+' : '-'}${formatPercent(Math.abs(x.pct))})`
const fans = (n: number, pct: number) => `${compactNumber(n)} (${formatPercent(pct)})`
const st = computed(() => g.value.finances[team.value.id]!.stadium)
const venue = computed(() => {
  if (!chosen.value) return { label: 'Stadium', name: st.value.name, line: `${formatNumber(st.value.capacity)} seats, ${st.value.ownership === 'owned' ? 'owned' : `${formatMoney(st.value.annualRent)}/year`}` }
  const real = moveVenues(g.value, team.value, chosen.value.there.cityId, chosen.value.there.crowd).find((v) => v.id.startsWith('real-'))
  return real ? { label: 'Existing stadium', name: real.label, line: `${formatNumber(real.stadium.capacity)} seats, ${formatMoney(real.stadium.annualRent)}/year` } : { label: 'Existing stadium', name: 'None', line: 'Local grounds only' }
})
const clubsHere = computed(() => {
  const p = place.value
  if (!p) return ''
  const near = [...p.here, ...p.inMarket]
  return near.length ? near.map((c) => clubName(c.team)).join(', ') : p.nearest ? `None. Nearest: ${clubName(p.nearest.team)}, ${formatNumber(Math.round(p.nearest.miles / 10) * 10)} miles` : 'None'
})
const promise = computed(() => { const m = lastMove(team.value); return m && m.stayUntil > g.value.clock.leagueYear && m.assistance > 0 ? `Until ${m.stayUntil}` : null })

const blocked = computed(() => moveBlocked(g.value, team.value.id, picked.value ?? undefined))
const movingOut = ref(false)
function moved() {
  movingOut.value = false
  picked.value = null
  window.scrollTo({ top: 0 })
}
</script>

<template>
  <MainScreen :title="teamFullName(team)" subtitle="Location">
    <div class="spread">
    <div class="top">
      <button class="btn small" @click="router.back()">Back</button>
      <div class="layers" role="group" aria-label="Show on the map">
        <button class="chip" :class="{ active: layer === 'people' }" :aria-pressed="layer === 'people'" @click="toggle('people')">People</button>
        <button class="chip" :class="{ active: layer === 'football' }" :aria-pressed="layer === 'football'" @click="toggle('football')">Football Fans</button>
        <button v-if="!standard" class="chip" :class="{ active: suggesting }" :aria-pressed="suggesting" @click="suggesting = !suggesting">Suggestions</button>
      </div>
    </div>

    <section class="panel map">
      <UsMap ref="map" :dots="dots" :markers="markers" :layer="layer" :nation="nation" @pick="pick" />
      <p v-if="layer === 'people'" class="key">Size: how many people. Last 10 years: <i class="fall" /> shrinking <i class="even" /> average <i class="rise" /> booming</p>
      <p v-else-if="layer === 'football'" class="key">Size: how many football fans. Interest: <i class="cold" /> low <i class="keen" /> high</p>
      <p class="key">
        <i class="dot home" /> {{ mine ? 'You' : 'This club' }} <i class="dot club" /> Other clubs <template v-if="suggesting && suggestions.length"><i class="dot suggest" /> {{ worthIt ? 'Suggested' : 'Best of the rest' }}</template>
      </p>
    </section>

    <div class="side">
    <section class="panel">
      <header class="city">
        <div v-if="searching" ref="search" class="search"><ComboBox :options="cities" placeholder="Find a city" @select="(id) => pick(id, true)" /></div>
        <h2 v-else>{{ city.name }}, {{ city.state }}<small>{{ picked ? '' : 'Current city' }}</small></h2>
        <button v-if="!searching" class="icon" aria-label="Find a city" @click="startSearch">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><circle cx="10" cy="10" r="6.5" /><path d="M15 15l6 6" /></svg>
        </button>
        <button v-else class="btn small" @click="searching = false">Cancel</button>
      </header>

      <template v-if="place">
        <table class="facts">
          <thead><tr><th /><th>City</th><th>Whole area</th></tr></thead>
          <tbody>
            <tr><th>People</th><td>{{ compactNumber(place.city.now) }}</td><td>{{ compactNumber(place.market.now) }}</td></tr>
            <tr><th>Last 10 years</th><td :class="place.city.added < 0 ? 'bad' : ''">{{ grew(place.city) }}</td><td :class="place.market.added < 0 ? 'bad' : ''">{{ grew(place.market) }}</td></tr>
            <tr><th>Football fans</th><td>{{ fans(place.football.city, place.football.cityPct) }}</td><td>{{ fans(place.football.market, place.football.marketPct) }}</td></tr>
          </tbody>
        </table>
        <ul class="details">
          <li><span>Other clubs in the area</span><span>{{ clubsHere }}</span></li>
          <li><span>{{ venue.label }}</span><span>{{ venue.name }}<small>{{ venue.line }}</small></span></li>
          <li v-if="chosen"><span>Financial assistance</span><span>{{ formatMoney(chosen.quote.assistance) }}<small>for staying {{ chosen.quote.stay }} years</small></span></li>
          <li v-if="chosen"><span>Cost of moving there</span><span>{{ formatMoney(chosen.quote.cost) }}</span></li>
          <li v-if="!picked && promise"><span>Promised to stay</span><span>{{ promise }}</span></li>
        </ul>
      </template>

      <template v-if="reasons.pros.length"><h3>Pros</h3><ul class="points good"><li v-for="t in reasons.pros" :key="t">{{ t }}</li></ul></template>
      <template v-if="reasons.cons.length"><h3>Cons</h3><ul class="points bad"><li v-for="t in reasons.cons" :key="t">{{ t }}</li></ul></template>
      <h3>Overall recommendation</h3>
      <p class="verdict" :class="reasons.tone">{{ reasons.verdict }}</p>

      <div v-if="chosen" class="actions">
        <button class="btn" @click="pick(team.cityId)">Back to {{ getCity(team.cityId).name }}</button>
        <button class="btn" :class="{ go: chosen.verdict === 'strong' && !blocked }" :disabled="!!blocked" @click="movingOut = true">Move the {{ teamNickname(team) }} Here…</button>
      </div>
      <p v-if="chosen && blocked" class="hint">{{ blocked }}</p>
    </section>

    <section v-if="!picked && suggesting && suggestions.length" class="panel">
      <h2>{{ worthIt ? 'Suggested Cities' : 'Best of the Rest' }}</h2>
      <p v-if="!worthIt" class="hint">None of these looks worth the trouble right now.</p>
      <ul class="others">
        <li v-for="c in suggestions" :key="c.there.cityId">
          <button @click="pick(c.there.cityId, true)">
            <span>{{ getCity(c.there.cityId).name }}, {{ getCity(c.there.cityId).state }}<small>{{ compactNumber(c.there.place.market.now) }} in the area</small></span>
            <span class="tag" :class="c.verdict">{{ TAGS[c.grade] }}</span>
          </button>
        </li>
      </ul>
    </section>

    </div>
    </div>

    <MoveDialog v-if="chosen && movingOut" :team="team" :move="chosen" @close="movingOut = false" @moved="moved" />
  </MainScreen>
</template>

<style scoped>
.top { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.layers { display: flex; gap: 6px; flex-wrap: wrap; }
.chip { min-height: 32px; padding: 4px 10px; border: 1px solid var(--panel-light); background: var(--panel); color: var(--ink); font: inherit; font-size: 12px; cursor: pointer; }
.chip.active { border-color: var(--accent); color: var(--accent); }
.spread, .side { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; }
.map { padding: 6px; }
/* On its side: the map stays put while the city beside it scrolls. */
@media (orientation: landscape) and (max-height: 560px) {
  .spread { grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr); grid-template-rows: auto 1fr; gap: 8px 10px; align-items: start; }
  .map { position: sticky; top: 52px; grid-row: 1 / 3; }
  .top { gap: 4px; }
  .layers { gap: 4px; }
  .chip.chip { padding: 4px 6px; font-size: 11px; }
  .key.key { margin-top: 3px; line-height: 1.3; font-size: 10px; letter-spacing: -0.2px; }
}
.key { margin: 6px 2px 0; font-size: 11px; opacity: 0.9; line-height: 1.6; }
.key i { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin: 0 2px 0 6px; vertical-align: -1px; }
.fall { background: rgb(90, 150, 235); }
.even { background: rgb(150, 150, 140); }
.rise { background: rgb(255, 150, 45); }
.cold { background: rgb(105, 110, 105); }
.keen { background: rgb(95, 230, 105); }
.key .home { background: #ffcd4a; }
.key .club { background: #c3c7c2; }
.key .suggest { background: #4bd3f2; }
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
.actions { display: grid; gap: 8px; margin-top: 12px; }
.hint { margin: 6px 0 0; font-size: 12px; opacity: 0.8; line-height: 1.4; }
.others { list-style: none; margin: 0; padding: 0; }
.others li { border-top: 1px solid var(--panel-light); }
.others button { display: flex; justify-content: space-between; align-items: center; gap: 10px; width: 100%; min-height: 46px; padding: 6px 0; background: none; border: 0; color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
.others small { display: block; font-size: 11px; opacity: 0.75; }
.tag { font-size: 12px; white-space: nowrap; }
.tag.strong { color: var(--good); font-weight: bold; }
.tag.fair { color: var(--accent); }
.tag.no { opacity: 0.7; }
</style>
