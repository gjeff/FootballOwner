import { defineStore } from 'pinia'
import { ref } from 'vue'
import { useGameStore } from './game'
import type { RosterPlan } from '@/engine/expansion/plan'
import { usualClubs, usualPlan } from '@/engine/expansion/plan'

// The league's growth while the owner is still deciding on it (Jeff, Dec 31): how many clubs, how
// they fill their rosters and the cities picked so far. Nothing is saved until the clubs join.

export const useExpansionPlan = defineStore('expansionPlan', () => {
  const clubs = ref(0)
  const roster = ref<RosterPlan>({ draft: true, protect: 0, rookies: 'first', extraPicks: false })
  const cityIds = ref<string[]>([])
  /** The league and year it was made for. */
  const made = ref('')

  /** A fresh plan for this league and year, or the one he was working on. */
  function open() {
    const s = useGameStore().game
    const key = `${s.id}-${s.clock.leagueYear}`
    if (made.value === key && clubs.value) return
    made.value = key
    setClubs(usualClubs(s))
    cityIds.value = []
  }
  /** The usual ways to fill the rosters depend on how many clubs there are. */
  function setClubs(n: number) {
    clubs.value = n
    roster.value = { ...usualPlan(useGameStore().game, n), rookies: roster.value.rookies, extraPicks: roster.value.extraPicks }
    cityIds.value = cityIds.value.slice(0, n)
  }
  function clear() {
    clubs.value = 0
    cityIds.value = []
  }
  return { clubs, roster, cityIds, open, setClubs, clear }
})
