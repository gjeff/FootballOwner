<script setup lang="ts">
import { useGameStore } from '@/stores/game'
import { useNewGameStore } from '@/stores/newGame'

// "Working…" while the game advances or the owner's action runs engine work (Jeff, Dec 13: a
// five-second season simulation looked frozen). It is on screen from the start but only fades
// in after half a second, as a CSS animation, which keeps running while the simulation blocks
// the page; quick steps never show it.
const store = useGameStore()
// New Game work too: generating an existing league plays a season.
const draft = useNewGameStore()
</script>

<template>
  <div v-if="(store.busy && !store.quiet) || draft.working" class="working" role="status" aria-live="polite">
    <div class="box"><span class="spinner" aria-hidden="true" />Working…</div>
  </div>
</template>

<style scoped>
.working {
  position: fixed; inset: 0; z-index: 100; display: flex; align-items: center; justify-content: center;
  background: rgba(0, 0, 0, 0.45); opacity: 0; animation: appear 0.15s ease-out 0.5s forwards; pointer-events: all;
}
.box {
  display: flex; align-items: center; gap: 10px; padding: 12px 18px;
  background: var(--panel); color: var(--ink); border: 2px solid var(--accent); box-shadow: 4px 4px 0 var(--shadow); font-size: 15px;
}
.spinner {
  width: 16px; height: 16px; border: 3px solid var(--panel-light); border-top-color: var(--accent); border-radius: 50%;
  animation: spin 0.8s linear infinite;
}
@keyframes appear { to { opacity: 1; } }
@keyframes spin { to { transform: rotate(360deg); } }
</style>
