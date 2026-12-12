<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useNewGameStore } from '@/stores/newGame'
import { CITIES, getCity } from '@/data/cities'
import { centroid, distanceMiles } from '@/engine/league/geo'
import ComboBox from '@/components/ui/ComboBox.vue'
import { cleanAbbreviation, isValidAbbreviation } from '@/engine/league/teamNames'

const router = useRouter()
const draft = useNewGameStore()

const poolCities = computed(() => draft.era.cityIds.map(getCity))
const center = computed(() => centroid(poolCities.value))

// Everything not in the era's suggested pool, nearest first
const otherCities = computed(() =>
  CITIES.filter((c) => !draft.era.cityIds.includes(c.id))
    .map((city) => ({ city, miles: Math.round(distanceMiles(center.value, city)) }))
    .sort((a, b) => a.miles - b.miles)
)

const pickedOutsidePool = computed(
  () => draft.cityId !== null && !draft.era.cityIds.includes(draft.cityId)
)
const otherValue = computed(() => (pickedOutsidePool.value ? draft.cityId! : ''))
const canContinue = computed(() => draft.cityId !== null && draft.teamLocationName.trim().length > 0 && isValidAbbreviation(draft.abbreviation))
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
    <h2>Choose your city</h2>

    <section class="panel">
      <h2>Suggested for {{ draft.startYear }}</h2>
      <div class="city-list">
        <button
          v-for="city in poolCities"
          :key="city.id"
          class="btn"
          :class="{ primary: draft.cityId === city.id }"
          @click="draft.setCity(city.id)"
        >
          {{ city.name }}, {{ city.state }}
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


    <section v-if="otherCities.length" class="panel">
    <h2>Somewhere else</h2>

    <ComboBox
    v-model="otherValue"
    :options="otherCityOptions"
    placeholder="Search for another city..."
    @select="onPickOther"
    />

    <p v-if="pickedOutsidePool" class="note">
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
      <button class="btn" @click="router.push({ name: 'new-game-year' })">Back</button>
      <button class="btn primary" :disabled="!canContinue" @click="router.push({ name: 'new-game-options' })">
        Next
      </button>
    </div>
  </main>
</template>

<style scoped>
.city-list { display: grid; gap: 8px; }
.city-select,
.note { margin: 8px 0 0; opacity: 0.8; font-size: 12px; }
.abbr { max-width: 6em; text-transform: uppercase; }

</style>
