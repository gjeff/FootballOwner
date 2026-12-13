<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import MainScreen from '@/components/layout/MainScreen.vue'
import { useGameStore } from '@/stores/game'
import { useHelpStore } from '@/stores/help'
import { PHASE_TITLES } from '@/types/game'
import { formatDate } from '@/utils/format'

// The frame for the in-game screens: phase title over the date, then a nav row naming the
// screen, whose arrows cycle through the screens in order (and wrap around).

export type ScreenId = 'game' | 'team-settings' | 'staff' | 'roster' | 'franchise-finances' | 'league-finances' | 'league-rules' | 'league-standings'

const ALL_SCREENS: { id: ScreenId; title: string }[] = [
  { id: 'game', title: 'Overview' },
  { id: 'league-finances', title: 'League Finances' },
  { id: 'team-settings', title: 'Team Settings' },
  // The GM and coaches, and the shortlist for any open job (General Management & Coaching §14).
  { id: 'staff', title: 'Staff' },
  // Every phase, whenever the owner's roster has anyone on it (Jeff, Dec 9).
  { id: 'roster', title: 'Roster' },
  { id: 'franchise-finances', title: 'Franchise Finances' },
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

const menu = [
  { action: 'news', label: 'News & Innovations' },
  { action: 'help', label: 'Help' },
  { action: 'exit', label: 'Save & Exit' },
]
function onMenu(action: string) {
  if (action === 'news') router.push({ name: 'news' })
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
