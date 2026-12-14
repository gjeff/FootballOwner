import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { Position } from '@/types/people'
import { exploreExtension, exploreTradeOffers, exploreUpgrades, type RequestResult } from '@/engine/acquisition/requests'
import { positionLabel } from '@/engine/league/positions'
import { useGameStore } from './game'

// The owner's requests (Player Acquisition §7) and trade decisions share one global dialog,
// opened from the Player Card, the Roster or the Overview.
export const useDealsStore = defineStore('deals', () => {
  const title = ref('')
  const result = ref<RequestResult | null>(null)
  const decisionId = ref<string | null>(null)
  const game = useGameStore()

  function show(t: string, r: RequestResult) {
    title.value = t
    result.value = r
    decisionId.value = null
  }
  const name = (id: string) => {
    const p = game.game.players.find((x) => x.id === id)
    return p ? `${p.firstName} ${p.lastName}` : 'him'
  }
  const tradeOffers = (playerId: string) => show(`Trade offers for ${name(playerId)}`, exploreTradeOffers(game.game, playerId))
  const extension = (playerId: string) => show(`Contract extension for ${name(playerId)}`, exploreExtension(game.game, playerId))
  const upgrades = (position: Position) => show(`Upgrades at ${positionLabel(game.game, position)}`, exploreUpgrades(game.game, position))
  const openDecision = (id: string) => {
    result.value = null
    decisionId.value = id
  }
  const close = () => {
    result.value = null
    decisionId.value = null
  }
  return { title, result, decisionId, tradeOffers, extension, upgrades, openDecision, close }
})
