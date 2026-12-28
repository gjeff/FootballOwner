import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { dropLayer, raiseLayer } from '@/utils/layers'

// The Player Card (Jeff, Dec 12) is one global dialog, opened from any screen by player id. A
// screen with a list (the roster) passes its players in order, so the card can step through
// them with a swipe (Jeff, Dec 14).
export const usePlayerCardStore = defineStore('playerCard', () => {
  const playerId = ref<string | null>(null)
  const list = ref<string[]>([])
  const layer = ref(0)
  // A player opened from a trade offer sits over the offer, which may itself be over the card of
  // the man being shopped: closing goes back to him (Jeff, Dec 28).
  const under: { playerId: string; list: string[]; layer: number }[] = []
  const open = (id: string, inOrder: string[] = []) => {
    if (playerId.value) under.push({ playerId: playerId.value, list: list.value, layer: layer.value })
    playerId.value = id
    list.value = inOrder.includes(id) ? [...inOrder] : []
    layer.value = raiseLayer(`card-${under.length}`, close)
  }
  const close = () => {
    dropLayer(`card-${under.length}`)
    const back = under.pop()
    playerId.value = back?.playerId ?? null
    list.value = back?.list ?? []
    layer.value = back?.layer ?? 0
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
  return { playerId, list, index, layer, open, close, step }
})
