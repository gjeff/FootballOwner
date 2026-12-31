<script setup lang="ts">
import { onUnmounted, ref, watch } from 'vue'
import GameDetails from './GameDetails.vue'
import type { GameResult } from '@/engine/sim/types'
import { dropLayer, raiseLayer } from '@/utils/layers'

// A finished game over the page it was opened from: long, so it scrolls between its title and Done.
const props = defineProps<{ result: GameResult | null; title: string }>()
const emit = defineEmits<{ close: [] }>()
const layer = ref(0)
const close = () => emit('close')
watch(() => props.result, (r) => { if (r) layer.value = raiseLayer('game-details', close); else dropLayer('game-details') })
onUnmounted(() => dropLayer('game-details'))
</script>

<template>
  <Teleport to="body">
    <div v-if="result" class="overlay" :style="{ zIndex: layer }" @click.self="close">
      <div class="sheet" role="dialog" aria-modal="true" :aria-label="title">
        <header>
          <h2>{{ title }}</h2>
          <button class="btn small go" @click="close">Done</button>
        </header>
        <div class="body"><GameDetails :key="result.gameId" :result="result" /></div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.overlay { position: fixed; inset: 0; background: rgba(0, 0, 0, 0.6); display: flex; align-items: center; justify-content: center; padding: 8px; }
.sheet { background: var(--bg, var(--panel)); color: var(--ink); border: 2px solid var(--panel-light); box-shadow: 4px 4px 0 var(--shadow); width: min(640px, 100%); max-height: min(94vh, 100%); display: flex; flex-direction: column; min-height: 0; }
header { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-bottom: 2px solid var(--panel-light); flex: none; }
h2 { margin: 0; font-size: 14px; flex: 1; min-width: 0; }
.body { overflow-y: auto; padding: 8px; min-height: 0; }
</style>
