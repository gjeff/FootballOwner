<script setup lang="ts">
import HoldButton from '@/components/ui/HoldButton.vue'
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useNewGameStore } from '@/stores/newGame'
import { maxTeams } from '@/data/eras'
import { NEW_LEAGUE_POPULARITY } from '@/data/league'
import ToggleRow from '@/components/ui/ToggleRow.vue'

const router = useRouter()
const draft = useNewGameStore()

const max = computed(() => maxTeams(draft.era))
const canContinue = computed(() => draft.leagueType !== null && draft.leagueName.trim().length > 0)
// Start New League in an era whose real league already existed starts with a share of its popularity.
const share = computed(() => Math.round((NEW_LEAGUE_POPULARITY[draft.options.difficulty] ?? 0.7) * 100))
const next = () => router.push({ name: draft.existing ? 'new-game-options' : 'new-game-city' })
</script>

<template>
  <main class="screen">
    <h2>Your league</h2>

    <section class="panel">
      <h2>League</h2>
      <div class="types">
        <button class="btn" :class="{ primary: draft.leagueType === 'new' }" @click="draft.setLeagueType('new')">Start New League</button>
        <button class="btn" :class="{ primary: draft.existing }" @click="draft.setLeagueType('existing')">Continue an Existing League</button>
      </div>
      <p v-if="!draft.leagueType" class="note left choose">Choose one to continue.</p>
      <p v-else-if="!draft.existing" class="note left">
        A brand-new league in {{ draft.startYear }}: no rosters yet, so every club builds its team in the first Free Agency.
        <template v-if="draft.era.takeover"> It starts with about {{ share }}% of the popularity the era's established league had (by difficulty), and smaller crowds to match.</template>
      </p>
      <p v-else class="note left">
        A league already under way: every club has its roster and staff, and last season's results are on the books.
        You pick a club from the standings and hire your own GM and coaches. Setting it up plays a season, which can take a minute.
      </p>
    </section>

    <section class="panel">
      <h2>League name</h2>
      <input v-model="draft.leagueName" class="text-input" type="text" maxlength="40" placeholder="League name" />
    </section>

    <section class="panel">
      <h2>Number of teams</h2>
      <div class="stepper">
        <HoldButton :disabled="draft.teamCount <= draft.era.teams.min" :step="() => draft.setTeamCount(draft.teamCount - 1)">−</HoldButton>
        <span class="count">{{ draft.teamCount }}</span>
        <HoldButton :disabled="draft.teamCount >= max" :step="() => draft.setTeamCount(draft.teamCount + 1)">+</HoldButton>
      </div>
      <p class="note">
        Suggested for {{ draft.startYear }}: {{ draft.era.teams.default }}
        (range {{ draft.era.teams.min }}–{{ max }})
      </p>
      <ToggleRow v-model="draft.standardCities" class="standard" label="Standardize city populations" />
      <p class="note left">
        Every city gets the same population and every market the same size, and every trip counts as the league's
        average distance. Where you put your club then gives it no built-in edge: fans and money come from how it's run.
      </p>
    </section>

    <div class="row">
      <button class="btn" @click="router.push({ name: 'new-game-year' })">Back</button>
      <button class="btn primary" :disabled="!canContinue" @click="next">Next</button>
    </div>
  </main>
</template>

<style scoped>
.stepper { display: flex; align-items: center; justify-content: center; gap: 24px; }
.stepper .btn { width: 56px; }
.count { min-width: 2ch; text-align: center; font-size: 24px; color: var(--accent); }
.note { margin: 12px 0 0; opacity: 0.8; font-size: 12px; text-align: center; }
.note.left { text-align: left; line-height: 1.4; }
.note.choose { color: var(--accent); opacity: 1; }
.types { display: grid; gap: 8px; }
.standard { margin-top: 12px; }
</style>
