import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { Position } from '@/types/people'
import { exploreAcquiring, exploreExtension, exploreTradeOffers, exploreUpgrades, type RequestResult } from '@/engine/acquisition/requests'
import { positionLabel } from '@/engine/league/positions'
import { useGameStore } from './game'
import { dropLayer, raiseLayer } from '@/utils/layers'

// The owner's requests (Player Acquisition §7) and trade decisions share one global dialog,
// opened from the Player Card, the Roster or the Overview.
export const useDealsStore = defineStore('deals', () => {
  const title = ref('')
  const result = ref<RequestResult | null>(null)
  const decisionId = ref<string | null>(null)
  const game = useGameStore()
  /** In front of whatever it was opened from (the Player Card stays open under it; Jeff, Dec 28). */
  const layer = ref(0)

  function show(t: string, r: RequestResult) {
    title.value = t
    result.value = r
    decisionId.value = null
    layer.value = raiseLayer('deals', close)
  }
  const name = (id: string) => {
    const p = game.game.players.find((x) => x.id === id)
    return p ? `${p.firstName} ${p.lastName}` : 'him'
  }
  const tradeOffers = (playerId: string) => show(`Trade offers for ${name(playerId)}`, exploreTradeOffers(game.game, playerId))
  const acquiring = (playerId: string) => show(`What would it take to get ${name(playerId)}?`, exploreAcquiring(game.game, playerId))
  const extension = (playerId: string) => show(`Contract extension for ${name(playerId)}`, exploreExtension(game.game, playerId))
  const upgrades = (position: Position) => show(`Upgrades at ${positionLabel(game.game, position)}`, exploreUpgrades(game.game, position))
  const openDecision = (id: string) => {
    result.value = null
    decisionId.value = id
    layer.value = raiseLayer('deals', close)
  }
  const close = () => {
    dropLayer('deals')
    result.value = null
    decisionId.value = null
  }
  return { title, result, decisionId, layer, tradeOffers, acquiring, extension, upgrades, openDecision, close }
})
