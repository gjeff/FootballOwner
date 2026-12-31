<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import MainScreen from '@/components/layout/MainScreen.vue'
import CityMap from '@/components/league/CityMap.vue'
import CityReport from '@/components/league/CityReport.vue'
import MoveDialog from '@/components/league/MoveDialog.vue'
import { useGameStore } from '@/stores/game'
import { getCity } from '@/data/cities'
import { teamFullName, teamNickname } from '@/engine/league/teamNames'
import { homeProspect, homeReasons, moveCase, moveReasons, suggestedCities, type Grade } from '@/engine/relocation/review'
import { promiseOf } from '@/engine/league/arrival'
import { moveBlocked, moveVenues } from '@/engine/relocation/move'
import { mapMarkers } from '@/engine/relocation/map'
import { compactNumber, formatMoney, formatNumber } from '@/utils/format'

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
const sameCity = (a: string, b: string) => g.value.world.cities[a]?.metro === g.value.world.cities[b]?.metro
const map = ref<InstanceType<typeof CityMap> | null>(null)
function pick(id: string, look = false) {
  picked.value = sameCity(id, team.value.cityId) ? null : id
  if (look) void nextTick(() => map.value?.show(picked.value ?? team.value.cityId))
}
watch(() => [route.params.teamId, route.query.city] as const, ([, city]) => { picked.value = null; if (typeof city === 'string' && g.value.world.cities[city]) pick(city) }, { immediate: true })

const suggesting = ref(true)
const suggestions = computed(() => suggestedCities(g.value, team.value.id))
const markers = computed(() => mapMarkers(g.value, team.value.id, suggesting.value ? suggestions.value.map((c) => c.there.cityId) : [], picked.value))
const TAGS: Record<Grade, string> = { great: 'Great move', good: 'Good move', fair: 'Worth a look', close: 'Close call', no: 'Not now', never: 'No' }
const worthIt = computed(() => suggestions.value.some((c) => c.verdict !== 'no'))

// ---- The city ----

const cityId = computed(() => picked.value ?? team.value.cityId)
const home = computed(() => (standard.value ? null : homeProspect(g.value, team.value.id)))
const chosen = computed(() => (picked.value && !standard.value ? moveCase(g.value, team.value.id, picked.value) : null))
const place = computed(() => (chosen.value?.there ?? home.value)?.place ?? null)
const reasons = computed(() => (chosen.value ? moveReasons(g.value, chosen.value) : homeReasons(g.value, team.value.id)))

const st = computed(() => g.value.finances[team.value.id]!.stadium)
const venue = computed(() => {
  if (!chosen.value) return { label: 'Stadium', name: st.value.name, line: `${formatNumber(st.value.capacity)} seats, ${st.value.ownership === 'owned' ? 'owned' : `${formatMoney(st.value.annualRent)}/year`}` }
  const real = moveVenues(g.value, team.value, chosen.value.there.cityId, chosen.value.there.crowd).find((v) => v.id.startsWith('real-'))
  return real ? { label: 'Existing stadium', name: real.label, line: `${formatNumber(real.stadium.capacity)} seats, ${formatMoney(real.stadium.annualRent)}/year` } : { label: 'Existing stadium', name: 'None', line: 'Local grounds only' }
})
const promise = computed(() => { const m = promiseOf(team.value); return m && m.stayUntil > g.value.clock.leagueYear && m.assistance > 0 ? `Until ${m.stayUntil}` : null })
const details = computed(() => [
  { label: venue.value.label, value: venue.value.name, line: venue.value.line },
  ...(chosen.value ? [
    { label: 'Financial assistance', value: formatMoney(chosen.value.quote.assistance), line: `for staying ${chosen.value.quote.stay} years` },
    { label: 'Cost of moving there', value: formatMoney(chosen.value.quote.cost) },
  ] : promise.value ? [{ label: 'Promised to stay', value: promise.value }] : []),
])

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
    <CityMap ref="map" v-model:suggesting="suggesting" :markers="markers" :home="mine ? 'You' : 'This club'" :suggested="suggesting && suggestions.length ? (worthIt ? 'Suggested' : 'Best of the rest') : null" @pick="pick">
      <button class="btn small" @click="router.back()">Back</button>
    </CityMap>

    <div class="side">
    <CityReport :key="cityId" :city-id="cityId" :note="picked ? '' : 'Current city'" :place="place" :details="place ? details : []" :reasons="reasons" @find="(id) => pick(id, true)">
      <div v-if="chosen" class="actions">
        <button class="btn" @click="pick(team.cityId)">Back to {{ getCity(team.cityId).name }}</button>
        <button class="btn" :class="{ go: chosen.verdict === 'strong' && !blocked }" :disabled="!!blocked" @click="movingOut = true">Move the {{ teamNickname(team) }} Here…</button>
      </div>
      <p v-if="chosen && blocked" class="hint">{{ blocked }}</p>
    </CityReport>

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
.spread, .side { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; }
/* On its side: the map stays put while the city beside it scrolls. */
@media (orientation: landscape) and (max-height: 560px) {
  .spread { grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr); grid-template-rows: auto 1fr; gap: 8px 10px; align-items: start; }
}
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
