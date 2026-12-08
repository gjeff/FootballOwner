<script setup lang="ts">
import { onMounted, ref } from 'vue'
import PixelDialog from '@/components/ui/PixelDialog.vue'
import { saveStorage } from '@/services/saveStorage'

// Same look as the first draft. New Game and Continue get wired to the game store when the
// new-game flow comes back (step 3).
const hasSave = ref(false)
const notYetOpen = ref(false)

onMounted(async () => {
  hasSave.value = await saveStorage.exists()
})

const isDev = import.meta.env.DEV
</script>

<template>
  <main class="entry">
    <h1>Football Owner</h1>
    <p class="tagline">Build a Dynasty</p>

    <button class="btn" @click="notYetOpen = true">New Game</button>
    <button class="btn primary" :disabled="!hasSave">Continue</button>

    <router-link v-if="isDev" :to="{ name: 'dev-ui-kit' }" class="dev-link">UI kit</router-link>

    <PixelDialog :open="notYetOpen" title="Not yet" @close="notYetOpen = false">
      <p>The new game flow comes back once the game engine is in place.</p>
      <template #footer>
        <button class="btn primary" @click="notYetOpen = false">OK</button>
      </template>
    </PixelDialog>
  </main>
</template>

<style scoped>
.entry {
  min-height: 100%;
  max-width: 480px;
  margin: 0 auto;
  padding: 24px;
  padding-top: 15vh;
  display: grid;
  align-content: start;
  gap: 16px;
  text-align: center;
}

.entry h1 {
  margin: 0;
  font-size: 32px;
  color: var(--accent);
}

.entry .tagline {
  margin: 0 0 24px;
  opacity: 0.8;
}

.entry .btn {
  width: 100%;
}

.dev-link {
  margin-top: 48px;
  opacity: 0.5;
  font-size: 12px;
}
</style>
