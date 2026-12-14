<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import MainScreen from '@/components/layout/MainScreen.vue'
import { useGameStore } from '@/stores/game'
import { useHelpStore } from '@/stores/help'
import { PHASE_TITLES } from '@/types/game'
import { formatDate } from '@/utils/format'
import { nextPhase } from '@/engine/calendar/plan'
import { useAttentionStore } from '@/stores/attention'

// The frame for the in-game screens: phase title over the date, then a nav row naming the
// screen, whose arrows cycle through the screens in order (and wrap around).

export type ScreenId = 'game' | 'team-settings' | 'staff' | 'roster' | 'franchise-finances' | 'stadium' | 'league-finances' | 'league-rules' | 'league-standings'

const ALL_SCREENS: { id: ScreenId; title: string }[] = [
  { id: 'game', title: 'Overview' },
  { id: 'league-finances', title: 'League Finances' },
  { id: 'team-settings', title: 'Team Settings' },
  // The GM and coaches, and the shortlist for any open job (General Management & Coaching §14).
  { id: 'staff', title: 'Staff' },
  // Every phase, whenever the owner's roster has anyone on it (Jeff, Dec 9).
  { id: 'roster', title: 'Roster' },
  { id: 'franchise-finances', title: 'Franchise Finances' },
  // One permanent screen for the venue (Stadium & Facilities §8).
  { id: 'stadium', title: 'Stadium & Facilities' },
  { id: 'league-rules', title: 'League Rules' },
  // Every phase (Jeff, Dec 12); last, so it's one step left of the Overview.
  { id: 'league-standings', title: 'Standings' },
]

const props = defineProps<{ screen: ScreenId }>()

const router = useRouter()
const store = useGameStore()
const help = useHelpStore()

const clock = computed(() => store.game.clock)
const SCREENS = computed(() => ALL_SCREENS.filter((s) => s.id !== 'roster' || store.hasRoster || props.screen === 'roster'))
const index = computed(() => SCREENS.value.findIndex((s) => s.id === props.screen))
const go = (step: number) => {
  const list = SCREENS.value
  router.push({ name: list[(index.value + step + list.length) % list.length]!.id })
}

// Continue to the next phase from any screen (Jeff, Dec 13). With required decisions open, it
// goes to the Overview's Needs Your Attention section instead.
const attention = useAttentionStore()
// In the regular season the menu moves on one Game Week at a time (Jeff, Dec 14); otherwise it
// goes to the next phase.
const weekly = computed(() => clock.value.phase === 'RegularSeason' && clock.value.gameWeek !== null)
const continueLabel = computed(() => {
  const s = store.game
  if (weekly.value) return `Simulate Week ${clock.value.gameWeek}`
  const next = s.yearPlan ? nextPhase(s.yearPlan, clock.value.phase) : null
  return next ? `Continue to ${PHASE_TITLES[next]}` : `Start the ${clock.value.leagueYear + 1} League Year`
})
const menu = computed(() => [
  { action: 'continue', label: continueLabel.value },
  { action: 'news', label: 'News & Innovations' },
  { action: 'help', label: 'Help' },
  { action: 'exit', label: 'Save & Exit' },
])
async function continueOn() {
  if (store.game.decisions.some((d) => d.mandatory)) {
    attention.request()
    if (props.screen !== 'game') router.push({ name: 'game' })
    return
  }
  const outcome = await store.advance(weekly.value ? { kind: 'simWeek' } : { kind: 'endOfPhase' })
  if (outcome?.stop.reason === 'gameOver') return router.push({ name: 'entry' })
  if (outcome?.stop.reason === 'decision') attention.request('New things need your attention.')
  if (props.screen !== 'game') router.push({ name: 'game' })
}
function onMenu(action: string) {
  if (action === 'continue') void continueOn()
  else if (action === 'news') router.push({ name: 'news' })
  else if (action === 'help') help.open('welcome')
  else {
    store.unload()
    router.push({ name: 'entry' })
  }
}
</script>

<template>
  <MainScreen
    :title="PHASE_TITLES[clock.phase]"
    :subtitle="formatDate(clock.date)"
    show-nav
    :nav-title="SCREENS[index]!.title"
    show-left-arrow
    show-right-arrow
    :menu-actions="menu"
    @previous="go(-1)"
    @next="go(1)"
    @menu-action="onMenu"
  >
    <slot />
  </MainScreen>
</template>
