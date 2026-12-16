<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useNewGameStore } from '@/stores/newGame'
import { formatMoney, formatNumber } from '@/utils/format'
import type { Stadium } from '@/types/finance'

// The stadium step, every new game (Jeff, Dec 14; Stadium & Facilities §5). A new league's club
// chooses from generated options: local grounds, a larger rental, or its own grounds. A club in
// an existing league always inherits its venue.

const router = useRouter()
const draft = useNewGameStore()

onMounted(() => {
  if (!draft.existing) draft.loadVenueOptions()
})

const inherited = computed<Stadium | null>(() => (draft.existing && draft.teamId ? (draft.prepared?.state.finances[draft.teamId]?.stadium ?? null) : null))
const ROOF = { outdoor: 'Open air', enclosed: 'Dome', retractable: 'Retractable roof' } as const
const describe = (v: Stadium) =>
  `${formatNumber(v.capacity)} seats · ${v.ownership === 'owned' ? 'owned' : `rent ${formatMoney(v.annualRent)} a year`} · ${ROOF[v.roof]}${v.surface === 'turf' ? ', turf' : ''}${v.lights ? ', lights' : ''}`
const back = () => router.push({ name: draft.existing ? 'new-game-team' : 'new-game-options' })
</script>

<template>
  <main class="screen">
    <h2>Your stadium</h2>

    <section v-if="inherited" class="panel">
      <h2>{{ inherited.name }}</h2>
      <p class="line">{{ describe(inherited) }}</p>
      <p class="line">Built {{ inherited.yearBuilt }} · condition {{ inherited.condition }} · facilities quality {{ inherited.quality }}</p>
      <p class="note">The club's home comes with it. Renovations, expansion or a new venue can be planned at any Start of League Year.</p>
    </section>

    <section v-else class="panel">
      <h2>Where will you play?</h2>
      <ul class="options">
        <li v-for="o in draft.venueOptions" :key="o.id">
          <button class="btn option" :class="{ primary: draft.stadiumOption === o.id }" @click="draft.stadiumOption = o.id">
            <strong>{{ o.label }}</strong>
            <span class="line">{{ o.stadium.name }} · {{ describe(o.stadium) }}</span>
            <span v-if="o.cost" class="line">Costs {{ formatMoney(o.cost) }} to build: paid from your starting money, borrowing the rest.</span>
            <span class="blurb">{{ o.blurb }}</span>
          </button>
        </li>
      </ul>
      <p v-if="!draft.venueOptions.length" class="note">
        {{ draft.working ? 'Looking at the venues in town…' : "This league couldn't be set up. Go back and try another city." }}
      </p>
    </section>

    <div class="row">
      <button class="btn" :disabled="draft.working" @click="back">Back</button>
      <button class="btn primary" :disabled="draft.working || (!inherited && !draft.venueOptions.length)" @click="router.push({ name: 'new-game-review' })">Next</button>
    </div>
  </main>
</template>

<style scoped>
.options { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.option { width: 100%; display: grid; gap: 3px; text-align: left; }
.line { font-size: 12px; opacity: 0.9; }
.blurb { font-size: 12px; opacity: 0.75; line-height: 1.35; }
.note { margin: 8px 0 0; font-size: 12px; opacity: 0.8; line-height: 1.4; }
</style>
