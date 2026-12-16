<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useNewGameStore } from '@/stores/newGame'
import ColorField from '@/components/ui/ColorField.vue'
import { CITIES, getCity } from '@/data/cities'
import { centroid, distanceMiles } from '@/engine/league/geo'
import ComboBox from '@/components/ui/ComboBox.vue'
import { TEAM_COLORS } from '@/data/teamNames'
import { cleanAbbreviation, isValidAbbreviation } from '@/engine/league/teamNames'
import { canFoundIn, franchiseCityOptions, takeoverCities } from '@/engine/league/franchiseCities'

const router = useRouter()
const draft = useNewGameStore()

// A takeover league's franchise cities for the chosen team count (Into the Future §2.1); otherwise the era's pool.
// Only an existing league's franchises are taken over; this screen is the new-league path, so a
// takeover era's cities are just the suggestions (Jeff, Dec 14).
const takeover = computed(() => !!draft.era.takeover && draft.existing)
const poolIds = computed(() => franchiseCityOptions(draft.era, draft.teamCount))
const poolCities = computed(() => poolIds.value.map(getCity))
/** Franchises in each takeover city (New York and Los Angeles have two). */
const teamsIn = computed(() => {
  const counts = new Map<string, number>()
  if (takeover.value) for (const id of takeoverCities(draft.era, draft.teamCount)) counts.set(id, (counts.get(id) ?? 0) + 1)
  return counts
})
const center = computed(() => centroid(poolCities.value))

// Everything not in the era's suggested pool that a club can start in, nearest first. Without
// standardized populations, that's only the cities the start year has data for.
const otherCities = computed(() =>
  CITIES.filter((c) => !poolIds.value.includes(c.id) && canFoundIn(draft.startYear, c.id, draft.standardCities))
    .map((city) => ({ city, miles: Math.round(distanceMiles(center.value, city)) }))
    .sort((a, b) => a.miles - b.miles)
)

const pickedOutsidePool = computed(
  () => draft.cityId !== null && !poolIds.value.includes(draft.cityId)
)
const otherValue = computed(() => (pickedOutsidePool.value ? draft.cityId! : ''))
const canContinue = computed(() => draft.cityId !== null && draft.teamLocationName.trim().length > 0 && isValidAbbreviation(draft.abbreviation))
const shuffleColors = () => {
  const others = TEAM_COLORS.filter((c) => c.primary !== draft.colors.primary)
  draft.colors = { ...others[Math.floor(Math.random() * others.length)]! }
}
const onAbbreviation = (e: Event) => (draft.abbreviation = cleanAbbreviation((e.target as HTMLInputElement).value))

// function onPickOther(e: Event) {
//   const id = (e.target as HTMLSelectElement).value
//   if (id) draft.setCity(id)
// }

function onPickOther(cityId: string) {
  if (cityId) {
    draft.setCity(cityId)
  }
}

const otherCityOptions = computed(() =>
  otherCities.value.map(o => ({
    value: o.city.id,
    label: `${o.city.name}, ${o.city.state}`,
    description: `${o.miles} mi away`
  }))
)

</script>

<template>
  <main class="screen">
    <h2>{{ takeover ? 'Choose your franchise' : 'Choose your city' }}</h2>

    <section class="panel">
      <h2>{{ takeover ? `The league's ${draft.teamCount} franchises` : `Suggested for ${draft.startYear}` }}</h2>
      <p v-if="takeover" class="note">You take over an established franchise. Where a city has two teams, you take one of them.</p>
      <div class="city-list">
        <button
          v-for="city in poolCities"
          :key="city.id"
          class="btn"
          :class="{ primary: draft.cityId === city.id }"
          @click="draft.setCity(city.id)"
        >
          {{ city.name }}, {{ city.state }}<span v-if="(teamsIn.get(city.id) ?? 0) > 1"> (2 teams)</span>
        </button>
      </div>
    </section>

    <!-- <section v-if="otherCities.length" class="panel">
      <h2>Somewhere else</h2>
      <select class="city-select" :value="otherValue" @change="onPickOther">
        <option value="">Choose another city…</option>
        <option v-for="o in otherCities" :key="o.city.id" :value="o.city.id">
          {{ o.city.name }}, {{ o.city.state }} · {{ o.miles }} mi away
        </option>
      </select>
      <p v-if="pickedOutsidePool" class="note">
        This is outside the suggested area. Travel costs will reflect the distance.
      </p>
    </section> -->


    <section v-if="!takeover && otherCities.length" class="panel">
    <h2>Somewhere else</h2>

    <ComboBox
    v-model="otherValue"
    :options="otherCityOptions"
    placeholder="Search for another city..."
    @select="onPickOther"
    />

    <p v-if="!draft.standardCities" class="note">
        To play in any city, turn on Standardize city populations in the League step.
    </p>

    <p v-if="pickedOutsidePool && !draft.standardCities" class="note">
        This is outside the suggested area. Travel costs will reflect the distance.
    </p>
    </section>


    <section class="panel">
      <h2>Location Name</h2>
      <input
        v-model="draft.teamLocationName"
        class="text-input"
        type="text"
        maxlength="30"
        placeholder="Team name"
      />
      <h2 class="field-heading">Mascot</h2>
      <input
        v-model="draft.mascotName"
        class="text-input"
        type="text"
        maxlength="30"
        placeholder="Mascot"
      />
      <p v-if="takeover" class="note">Leave blank to keep the franchise's own mascot; you'll meet it when the league starts.</p>
      <h2 class="field-heading">Team Colors</h2>
      <div class="colors">
        <ColorField v-model="draft.colors.primary" label="Main" />
        <ColorField v-model="draft.colors.accent" label="Accent" />
        <span class="preview" :style="{ background: draft.colors.primary, color: draft.colors.accent, borderColor: draft.colors.accent }">
          {{ draft.abbreviation || 'ABC' }}
        </span>
        <button type="button" class="btn small" @click="shuffleColors">Shuffle</button>
      </div>
      <h2 class="field-heading">Abbreviation</h2>
      <input
        :value="draft.abbreviation"
        class="text-input abbr"
        type="text"
        maxlength="3"
        placeholder="CLE"
        autocapitalize="characters"
        @input="onAbbreviation"
      />
      <p class="note">Two or three letters, used in game summaries. Other teams get their city's code.</p>
    </section>


    <div class="row">
      <button class="btn" @click="router.push({ name: 'new-game-league' })">Back</button>
      <button class="btn primary" :disabled="!canContinue" @click="router.push({ name: 'new-game-options' })">
        Next
      </button>
    </div>
  </main>
</template>

<style scoped>
.city-list { display: grid; gap: 8px; }
/* Scrolls inside the panel, showing about four and a half cities so the longer list below is obvious. */
.city-list { max-height: calc(4.5 * 46px + 4 * 8px); overflow-y: auto; padding: 4px 6px 4px 4px; overscroll-behavior: contain; }
.city-select,
.note { margin: 8px 0 0; opacity: 0.8; font-size: 12px; }
.abbr { max-width: 6em; text-transform: uppercase; }

.colors { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.swatch-field { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; }
.swatch-field input[type='color'] { width: 36px; height: 28px; padding: 0; border: 1px solid var(--panel-light); background: none; cursor: pointer; }
.preview { display: inline-grid; place-items: center; min-width: 44px; height: 28px; padding: 0 6px; border: 2px solid; font-weight: bold; letter-spacing: 1px; }
</style>
