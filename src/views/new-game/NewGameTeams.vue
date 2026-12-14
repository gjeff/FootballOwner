<script setup lang="ts">
import { onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useNewGameStore } from '@/stores/newGame'

// Continue an Existing League (Jeff, Dec 14): the league's clubs with last season's records, in
// the final order. The champion is marked; clubs with the same record share a place ("t-2nd").

const router = useRouter()
const draft = useNewGameStore()

onMounted(() => draft.prepare())

const ordinal = (n: number) => {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`
}
const record = (r: { wins: number; losses: number; ties: number }) => `${r.wins}-${r.losses}${r.ties ? `-${r.ties}` : ''}`
function choose(id: string) {
  draft.pickTeam(id)
  router.push({ name: 'new-game-team' })
}
</script>

<template>
  <main class="screen">
    <h2>Choose your club</h2>
    <section v-if="draft.prepared" class="panel">
      <h2>{{ draft.prepared.priorYear }} final standings</h2>
      <ul class="teams">
        <li v-for="r in draft.prepared.prior" :key="r.franchiseId">
          <button class="btn team" :class="{ primary: draft.teamId === r.franchiseId }" @click="choose(r.franchiseId)">
            <span class="name">{{ r.name }}</span>
            <span class="rec">{{ record(r) }}</span>
            <span class="place" :class="{ champ: r.champion }">{{ r.champion ? 'Champion' : `${r.tied ? 't-' : ''}${ordinal(r.place)}` }}</span>
          </button>
        </li>
      </ul>
      <p class="note">You become the club's owner. Its players and stadium are yours; its GM and coaches leave, and hiring their replacements is your first decision.</p>
    </section>
    <p v-else class="note">Setting up the league and playing last season…</p>

    <div class="row">
      <button class="btn" :disabled="draft.working" @click="router.push({ name: 'new-game-options' })">Back</button>
    </div>
  </main>
</template>

<style scoped>
.teams { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.team { width: 100%; display: grid; grid-template-columns: 1fr auto 76px; gap: 8px; align-items: center; text-align: left; }
.name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rec { font-variant-numeric: tabular-nums; }
.place { text-align: right; font-size: 12px; opacity: 0.85; }
.place.champ { color: var(--accent); opacity: 1; }
.note { margin: 10px 0 0; font-size: 12px; opacity: 0.8; line-height: 1.4; }
</style>
