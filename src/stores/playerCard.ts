import { defineStore } from 'pinia'
import { ref } from 'vue'

// The Player Card (Jeff, Dec 12) is one global dialog, opened from any screen by player id.
export const usePlayerCardStore = defineStore('playerCard', () => {
  const playerId = ref<string | null>(null)
  const open = (id: string) => {
    playerId.value = id
  }
  const close = () => {
    playerId.value = null
  }
  return { playerId, open, close }
})
