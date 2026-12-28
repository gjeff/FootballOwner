<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import MainScreen from '@/components/layout/MainScreen.vue'
import TeamIdentityForm from '@/components/teams/TeamIdentityForm.vue'
import { useGameStore } from '@/stores/game'
import { getCity } from '@/data/cities'
import { teamColorsOf, teamFullName } from '@/engine/league/teamNames'

// Change AI Teams (Jeff, Dec 28): rename and recolor the other clubs, e.g. to look like a real
// league. What they're called only: each keeps its city, market, roster and history.

const router = useRouter()
const game = useGameStore()

const teams = computed(() =>
  game.game.franchises
    .filter((f) => f.id !== game.game.userFranchiseId)
    .map((f) => ({ ...f, full: teamFullName(f), colors: teamColorsOf(f), city: getCity(f.cityId) }))
    .sort((a, b) => a.city.name.localeCompare(b.city.name) || a.full.localeCompare(b.full)),
)
const editing = ref<string | null>(null)
const done = () => router.push({ name: 'game' })
</script>

<template>
  <MainScreen title="Change AI Teams" subtitle="Names and colors only">
    <section class="panel">
      <p class="note">Give any club a new location name, mascot, abbreviation or colors. It still plays in the same city, with the same fans and players.</p>
      <ul class="teams">
        <li v-for="t in teams" :key="t.id">
          <button class="team" :aria-expanded="editing === t.id" @click="editing = editing === t.id ? null : t.id">
            <span class="code" :style="{ background: t.colors.primary, color: t.colors.accent, borderColor: t.colors.accent }">{{ t.abbreviation }}</span>
            <span class="names"><span>{{ t.full }}</span><span class="city">Plays in {{ t.city.name }}, {{ t.city.state }}</span></span>
            <span aria-hidden="true">{{ editing === t.id ? '−' : '+' }}</span>
          </button>
          <TeamIdentityForm v-if="editing === t.id" class="form" :team="t" with-name @saved="editing = null" />
        </li>
      </ul>
    </section>
    <button class="btn go" @click="done">Done</button>
  </MainScreen>
</template>

<style scoped>
.note { margin: 0 0 8px; font-size: 12px; opacity: 0.85; line-height: 1.4; }
.teams { list-style: none; margin: 0; padding: 0; }
.teams li { border-top: 1px solid var(--panel-light); }
.team { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: 10px; width: 100%; min-height: 48px; padding: 6px 0; background: none; border: 0; color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
.code { display: inline-grid; place-items: center; min-width: 44px; height: 28px; padding: 0 6px; border: 2px solid; font-weight: bold; letter-spacing: 1px; }
.names { display: grid; min-width: 0; overflow-wrap: anywhere; }
.city { font-size: 11px; opacity: 0.7; }
.form { padding: 6px 0 14px; }
</style>
