<script setup lang="ts">
import { useRouter } from 'vue-router'
import { useNewGameStore } from '@/stores/newGame'
import { ERAS, isEraPlayable } from '@/data/eras'

const router = useRouter()
const draft = useNewGameStore()
</script>

<template>
  <main class="screen">
    <h2>Pick a starting year</h2>

    <button
      v-for="era in ERAS"
      :key="era.year"
      class="btn"
      :class="{ primary: draft.startYear === era.year }"
      :disabled="!isEraPlayable(era)"
      @click="draft.setYear(era.year)"
    >
      {{ era.year }} · {{ era.title }}
    </button>

    <p class="blurb">{{ draft.era.blurb }}</p>

    <div class="row">
      <button class="btn" @click="router.push({ name: 'entry' })">Back</button>
      <button class="btn primary" @click="router.push({ name: 'new-game-league' })">Next</button>
    </div>
  </main>
</template>

<style scoped>
.blurb { margin: 0; opacity: 0.8; min-height: 3em; }
.row { display: flex; justify-content: space-between; gap: 12px; }
</style>
