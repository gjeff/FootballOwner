import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import type { AdvanceOutcome, AdvanceRequest } from '@/types/calendar'
import type { Franchise, GameState } from '@/types/game'
import type { NewGameConfig } from '@/types/newGame'
import { createNewGame } from '@/engine/league/newGame'
import { advance as advanceEngine } from '@/engine/phases/advance'
import { saveStorage } from '@/services/saveStorage'

// The one place game state lives in the UI. The engine is pure (state in, state out), so the
// state is held in a shallowRef and replaced whole: no deep reactive proxies reach the engine,
// and every change is a single assignment that also gets saved.

export const useGameStore = defineStore('game', () => {
  const state = shallowRef<GameState | null>(null)
  const hasSave = ref(false)
  const busy = ref(false)
  const lastOutcome = shallowRef<AdvanceOutcome | null>(null)

  const isLoaded = computed(() => state.value !== null)

  /** The loaded game. Only for screens behind the router's needsGame guard. */
  const game = computed(() => {
    if (!state.value) throw new Error('No game loaded')
    return state.value
  })
  const userFranchise = computed<Franchise>(() => game.value.franchises.find((f) => f.id === game.value.userFranchiseId)!)

  async function checkSave() {
    hasSave.value = await saveStorage.exists()
  }

  async function continueGame(): Promise<boolean> {
    if (state.value) return true
    const loaded = await saveStorage.load()
    state.value = loaded
    return loaded !== null
  }

  async function commit(next: GameState) {
    state.value = next
    await saveStorage.save(next)
    hasSave.value = true
  }

  async function newGame(config: NewGameConfig) {
    lastOutcome.value = null
    await commit(createNewGame(config))
  }

  async function advance(request: AdvanceRequest): Promise<AdvanceOutcome | null> {
    if (!state.value || busy.value) return null
    busy.value = true
    try {
      const { state: next, outcome } = advanceEngine(state.value, request)
      lastOutcome.value = outcome
      if (next !== state.value) await commit(next)
      return outcome
    } finally {
      busy.value = false
    }
  }

  /** Leave to the Entry screen. Everything is already saved after each change. */
  function unload() {
    state.value = null
    lastOutcome.value = null
  }

  return { state, hasSave, busy, lastOutcome, isLoaded, game, userFranchise, checkSave, continueGame, newGame, advance, unload }
})
