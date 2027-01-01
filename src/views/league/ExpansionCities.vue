<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import MainScreen from '@/components/layout/MainScreen.vue'
import CityMap from '@/components/league/CityMap.vue'
import CityReport from '@/components/league/CityReport.vue'
import PixelDialog from '@/components/ui/PixelDialog.vue'
import { useExpansionPlan } from '@/stores/expansionPlan'
import { useGameStore } from '@/stores/game'
import { getCity } from '@/data/cities'
import { cityBlocked, cityCase, cityReasons, expansionBlocked, suggestedHomes, withPlanned } from '@/engine/expansion/plan'
import { planBlocked, plannedCases } from '@/engine/expansion/found'
import { moveVenues } from '@/engine/relocation/move'
import type { Grade } from '@/engine/relocation/review'
import { mapMarkers } from '@/engine/relocation/map'
import { compactNumber, formatMoney, formatNumber } from '@/utils/format'

// A city for every new club, one at a time (Jeff, Dec 31), on the same map and with the same report
// as a move. Each is judged with the ones before it in place. The new owners see to the rest.

const router = useRouter()
const route = useRoute()
const store = useGameStore()
const g = computed(() => store.game)
const plan = useExpansionPlan()
plan.open()

const standard = computed(() => !!g.value.options.standardCities)
const done = computed(() => plan.cityIds.length >= plan.clubs)
/** The league with the clubs placed so far. */
const league = computed(() => withPlanned(g.value, plan.cityIds))
/** Investors who asked for a club are looked at first. */
const asked = typeof route.query.city === 'string' && g.value.world.cities[route.query.city] && !plan.cityIds.length ? route.query.city : null
const picked = ref<string | null>(asked)
const map = ref<InstanceType<typeof CityMap> | null>(null)
function pick(id: string, look = false) {
  picked.value = id
  if (look) void nextTick(() => map.value?.show(id))
}

const suggesting = ref(true)
const suggestions = computed(() => (done.value ? [] : suggestedHomes(league.value)))
const markers = computed(() => mapMarkers(league.value, null, suggesting.value ? suggestions.value.map((c) => c.there.cityId) : [], picked.value))
const TAGS: Record<Grade, string> = { great: 'Great', good: 'Good', fair: 'Could work', close: 'Risky', no: 'Poor', never: 'No' }
const tone = (x: Grade) => (x === 'great' || x === 'good' ? 'strong' : x === 'fair' ? 'fair' : 'no')

const here = computed(() => (picked.value ? cityCase(league.value, picked.value) : null))
const reasons = computed(() => (here.value ? cityReasons(league.value, here.value) : null))
const blocked = computed(() => expansionBlocked(g.value) ?? (here.value ? cityBlocked(league.value, here.value) : null))
const details = computed(() => {
  const c = here.value
  if (!c) return []
  const real = moveVenues(g.value, { name: '', mascot: '' }, c.there.cityId, c.there.crowd).find((v) => v.id.startsWith('real-'))
  return [
    { label: 'Existing stadium', value: real?.label ?? 'None', line: real ? `${formatNumber(real.stadium.capacity)} seats` : 'Local grounds only' },
    ...(c.grade === 'never' ? [] : [
      { label: 'Expansion fee', value: formatMoney(c.fee), line: 'paid to the league' },
      ...(c.assistance ? [{ label: 'Financial assistance', value: formatMoney(c.assistance), line: `to the new owner, for staying ${c.stay} years` }] : []),
    ]),
  ]
})

function place() {
  if (!picked.value || blocked.value || !here.value) return
  plan.cityIds = [...plan.cityIds, here.value.there.cityId]
  picked.value = null
  window.scrollTo({ top: 0 })
}
const remove = (i: number) => (plan.cityIds = plan.cityIds.filter((_, k) => k !== i))
const cases = computed(() => plannedCases(g.value, plan.cityIds))
const fees = computed(() => cases.value.reduce((t, c) => t + c.fee, 0))
const share = computed(() => (g.value.leagueFinances?.shares[g.value.userFranchiseId] ?? 0) * (g.value.franchises.length / (g.value.franchises.length + plan.clubs)))
const whole = computed(() => ({ ...plan.roster, cityIds: plan.cityIds }))
const problem = computed(() => (done.value ? planBlocked(g.value, whole.value) : null))
const placeName = (id: string) => `${getCity(id).name}, ${getCity(id).state}`

const sure = ref(false)
async function go() {
  await store.addClubs(whole.value)
  sure.value = false
  plan.clear()
  await router.replace({ name: 'league-expansion' })
}
</script>

<template>
  <MainScreen title="Expansion" :subtitle="done ? 'Ready' : `Club ${plan.cityIds.length + 1} of ${plan.clubs}`">
    <div class="spread">
      <CityMap ref="map" v-model:suggesting="suggesting" :markers="markers" :home="plan.cityIds.length ? 'New clubs' : ''" :suggested="suggesting && suggestions.length ? 'Suggested' : null" @pick="pick">
        <button class="btn small" @click="router.push({ name: 'expansion-setup', query: route.query })">Back</button>
      </CityMap>

      <div class="side">
        <section v-if="plan.cityIds.length" class="panel">
          <h2>New Clubs</h2>
          <ul class="others">
            <li v-for="(c, i) in cases" :key="c.there.cityId" class="placed">
              <span>{{ placeName(c.there.cityId) }}<small>Fee {{ formatMoney(c.fee) }}</small></span>
              <button class="btn small" @click="remove(i)">Remove</button>
            </li>
          </ul>
          <template v-if="done">
            <ul class="details total">
              <li><span>To the league</span><span>{{ formatMoney(fees) }}</span></li>
              <li><span>Your share, at the end of the year</span><span>about {{ formatMoney(Math.round(fees * share)) }}</span></li>
            </ul>
            <p class="hint">Their owners will name them, find them a stadium and hire their staff. You can rename a club under Customize.</p>
            <button class="btn go wide" :disabled="!!problem" @click="sure = true">Add {{ plan.clubs === 1 ? 'This Club' : 'These Clubs' }}…</button>
            <p v-if="problem" class="hint">{{ problem }}</p>
          </template>
        </section>

        <CityReport v-if="here && reasons && !done" :key="here.there.cityId" :city-id="here.there.cityId" :place="standard ? null : here.there.place" :details="details" :reasons="reasons" @find="(id) => pick(id, true)">
          <div class="actions">
            <button v-if="suggestions.length" class="btn" @click="picked = null">Back to the Suggestions</button>
            <button class="btn" :class="{ go: !blocked && tone(here.grade) === 'strong' }" :disabled="!!blocked" @click="place">Put a Club Here</button>
          </div>
          <p v-if="blocked" class="hint">{{ blocked }}</p>
        </CityReport>

        <section v-else-if="!done" class="panel">
          <h2>{{ suggestions.length ? 'Best Places for a Club' : 'Pick a City' }}</h2>
          <p class="hint">Tap a city here or on the map.{{ standard ? ' With standardized cities, every town is worth the same.' : '' }}</p>
          <ul class="others">
            <li v-for="c in suggestions" :key="c.there.cityId">
              <button @click="pick(c.there.cityId, true)">
                <span>{{ placeName(c.there.cityId) }}<small>{{ compactNumber(c.there.place.market.now) }} in the area · fee {{ formatMoney(c.fee) }}</small></span>
                <span class="tag" :class="tone(c.grade)">{{ TAGS[c.grade] }}</span>
              </button>
            </li>
          </ul>
        </section>
      </div>
    </div>

    <PixelDialog :open="sure" title="Add the New Clubs?" @close="sure = false">
      <p>{{ plan.cityIds.map((c) => getCity(c).name).join(' and ') }} will play this season, and the league will have {{ g.franchises.length + plan.clubs }} clubs. This can't be undone.</p>
      <template #footer>
        <button class="btn" @click="sure = false">Not Yet</button>
        <button class="btn go" :disabled="store.busy" @click="go">Yes, Add Them</button>
      </template>
    </PixelDialog>
  </MainScreen>
</template>

<style scoped>
.spread, .side { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; }
@media (orientation: landscape) and (max-height: 560px) {
  .spread { grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr); grid-template-rows: auto 1fr; gap: 8px 10px; align-items: start; }
}
.actions { display: grid; gap: 8px; margin-top: 12px; }
.hint { margin: 6px 0; font-size: 12px; opacity: 0.8; line-height: 1.4; }
.others { list-style: none; margin: 0; padding: 0; }
.others li { border-top: 1px solid var(--panel-light); }
.others li > button:not(.btn), .placed { display: flex; justify-content: space-between; align-items: center; gap: 10px; width: 100%; min-height: 46px; padding: 6px 0; background: none; border: 0; color: var(--ink); font: inherit; text-align: left; }
.others li > button:not(.btn) { cursor: pointer; }
.others small { display: block; font-size: 11px; opacity: 0.75; }
.total { margin-top: 8px; }
.wide { width: 100%; }
.tag { font-size: 12px; white-space: nowrap; }
.tag.strong { color: var(--good); font-weight: bold; }
.tag.fair { color: var(--accent); }
.tag.no { opacity: 0.7; }
</style>
