import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

// The Player Card (Jeff, Dec 12) is one global dialog, opened from any screen by player id. A
// screen with a list (the roster) passes its players in order, so the card can step through
// them with a swipe (Jeff, Dec 14).
export const usePlayerCardStore = defineStore('playerCard', () => {
  const playerId = ref<string | null>(null)
  const list = ref<string[]>([])
  const open = (id: string, inOrder: string[] = []) => {
    playerId.value = id
    list.value = inOrder.includes(id) ? [...inOrder] : []
  }
  const close = () => {
    playerId.value = null
    list.value = []
  }
  const index = computed(() => (playerId.value ? list.value.indexOf(playerId.value) : -1))
  /** The next (+1) or previous (-1) player of the list, if there is one. */
  const step = (by: 1 | -1) => {
    const i = index.value
    if (i < 0) return false
    const id = list.value[i + by]
    if (id) playerId.value = id
    return !!id
  }
  return { playerId, list, index, open, close, step }
})
