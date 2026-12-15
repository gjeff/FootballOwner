<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import PixelDialog from '@/components/ui/PixelDialog.vue'
import { useGameStore } from '@/stores/game'
import { useNewGameStore } from '@/stores/newGame'
import { useDevModeStore } from '@/stores/devMode'

const router = useRouter()
const game = useGameStore()
const draft = useNewGameStore()
const confirmOpen = ref(false)

onMounted(() => game.checkSave())

async function onContinue() {
  if (await game.continueGame()) router.push({ name: 'game' })
}

function onNewGame() {
  // Don't silently overwrite an existing save
  if (game.hasSave) confirmOpen.value = true
  else startNew()
}

function startNew() {
  confirmOpen.value = false
  game.unload()
  draft.reset()
  router.push({ name: 'new-game-year' })
}

const isDev = import.meta.env.DEV

// Seven taps on the title turn the developer tools on or off, in any build (Jeff, Dec 15).
const dev = useDevModeStore()
const TAPS = 7
let taps = 0
let lastTap = 0
const notice = ref('')
function tapTitle() {
  const now = Date.now()
  taps = now - lastTap < 1000 ? taps + 1 : 1
  lastTap = now
  if (taps < TAPS) return
  taps = 0
  dev.toggle()
  notice.value = `Developer tools are ${dev.on ? 'on' : 'off'}.`
}
</script>

<template>
  <main class="entry">
    <h1 @click="tapTitle">Football Owner</h1>
    <p class="tagline">Build a Dynasty</p>

    <button class="btn" @click="onNewGame">New Game</button>
    <button class="btn primary" :disabled="!game.hasSave" @click="onContinue">Continue</button>

    <router-link v-if="isDev" :to="{ name: 'dev-ui-kit' }" class="dev-link">UI kit</router-link>

    <p v-if="notice" class="dev-notice" role="status">{{ notice }}</p>

    <PixelDialog :open="confirmOpen" title="Start a new game?" @close="confirmOpen = false">
      <p>This replaces your saved game.</p>
      <template #footer>
        <button class="btn" @click="confirmOpen = false">Cancel</button>
        <button class="btn primary" @click="startNew">New Game</button>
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

.dev-notice { margin: 0; font-size: 12px; }

.dev-link {
  margin-top: 48px;
  opacity: 0.5;
  font-size: 12px;
}
</style>
