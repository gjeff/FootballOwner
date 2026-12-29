<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import MainScreen from '@/components/layout/MainScreen.vue'
import PixelDialog from '@/components/ui/PixelDialog.vue'
import { useGameStore } from '@/stores/game'
import { useHelpStore } from '@/stores/help'
import { useDevModeStore } from '@/stores/devMode'
import { PHASE_TITLES } from '@/types/game'
import { formatDate } from '@/utils/format'
import { nextStop } from '@/engine/calendar/plan'
import { weekName } from '@/utils/weekLabel'
import { weeksToPlay } from '@/engine/season/playersOfGame'
import { useAdvance, usePlayWeeks } from './advanceFlow'
import { WEEKLY_PHASES } from './watch'

// The frame for the in-game screens: phase title over the date, then a nav row naming the
// screen, whose arrows cycle through the screens in order (and wrap around).

export type ScreenId = 'game' | 'team-settings' | 'staff' | 'roster' | 'franchise-finances' | 'stadium' | 'league-finances' | 'league-rules' | 'league-leaders' | 'league-standings'

const ALL_SCREENS: { id: ScreenId; title: string }[] = [
  { id: 'game', title: 'Overview' },
  { id: 'league-finances', title: 'League Finances' },
  // The league's money, then his own (Jeff, Dec 29).
  { id: 'franchise-finances', title: 'Franchise Finances' },
  { id: 'team-settings', title: 'Team Settings' },
  // The GM and coaches, and the shortlist for any open job (General Management & Coaching §14).
  { id: 'staff', title: 'Staff' },
  // Every phase, whenever the owner's roster has anyone on it (Jeff, Dec 9).
  { id: 'roster', title: 'Roster' },
  // One permanent screen for the venue (Stadium & Facilities §8).
  { id: 'stadium', title: 'Stadium & Facilities' },
  { id: 'league-rules', title: 'League Rules' },
  // Player and team stats for any season (Jeff, Dec 15).
  { id: 'league-leaders', title: 'Leaders' },
  // Every phase (Jeff, Dec 12); last, so it's one step left of the Overview.
  { id: 'league-standings', title: 'Standings' },
]

const props = defineProps<{ screen: ScreenId }>()

const router = useRouter()
const store = useGameStore()
const help = useHelpStore()
const dev = useDevModeStore()

// A screen explains itself the first time it opens. The Overview (after the first hiring) and
// Team Settings (the new game walkthrough) decide for themselves.
onMounted(() => {
  if (props.screen !== 'game' && props.screen !== 'team-settings') void help.showOnce(`screen:${props.screen}`)
})

const clock = computed(() => store.game.clock)
const SCREENS = computed(() => ALL_SCREENS.filter((s) => s.id !== 'roster' || store.hasRoster || props.screen === 'roster'))
const index = computed(() => SCREENS.value.findIndex((s) => s.id === props.screen))
const go = (step: number) => {
  const list = SCREENS.value
  router.push({ name: list[(index.value + step + list.length) % list.length]!.id })
}

// Continue to the next phase from any screen (Jeff, Dec 13). With required decisions open, it
// goes to the Overview's Needs Your Attention section instead.
// In the regular season and postseason the menu plays the next Game Week and opens the game
// screen (Jeff, Dec 14); otherwise it goes on to the next phase.
const weekly = computed(() => WEEKLY_PHASES.includes(clock.value.phase) && clock.value.gameWeek !== null)
const continueLabel = computed(() => {
  const s = store.game
  if (weekly.value) return `Play ${weekName(clock.value.phase, clock.value.gameWeek)}`
  const next = s.yearPlan ? nextStop(s.yearPlan, clock.value.phase) : null
  return next ? `Continue to ${PHASE_TITLES[next]}` : `Start the ${clock.value.leagueYear + 1} League Year`
})
const severalWeeks = computed(() => weeksToPlay(store.game))
const menu = computed(() => [
  { action: 'continue', label: continueLabel.value },
  ...(severalWeeks.value ? [{ action: 'weeks', label: `Play Next ${severalWeeks.value} Weeks` }] : []),
  { action: 'goto', label: 'Go To…' },
  { action: 'news', label: 'News & Innovations' },
  { action: 'customize', label: 'Customize…' },
  { action: 'help', label: 'Help' },
  ...(dev.on ? [{ action: 'resetHelp', label: 'Reset Tutorials' }] : []),
  { action: 'exit', label: 'Save & Exit' },
])
// Go To (Jeff, Dec 17): every screen open in this phase, in the arrows' order, then the ones
// that aren't on the arrows.
const goingTo = ref(false)
// Customize (Jeff, Dec 28): what things are called and look like.
const customizing = ref(false)
const destinations = computed(() => [
  ...SCREENS.value.map((s) => ({ name: s.id as string, title: s.title })),
  ...(store.game.review ? [{ name: 'review', title: store.game.review.title }] : []),
  ...(store.game.awards?.length ? [{ name: 'awards', title: 'Season Awards' }] : []),
  { name: 'news', title: 'News & Innovations' },
])
function jump(name: string) {
  goingTo.value = false
  if (name !== props.screen) void router.push({ name })
}

const advance = useAdvance()
async function continueOn() {
  const started = await advance(weekly.value ? { kind: 'playWeek' } : { kind: 'endOfPhase' })
  if (!started && props.screen !== 'game') void router.push({ name: 'game' })
}
const playWeeks = usePlayWeeks()
async function playSeveral() {
  const started = await playWeeks(severalWeeks.value)
  if (!started && props.screen !== 'game') void router.push({ name: 'game' })
}
function onMenu(action: string) {
  if (action === 'continue') void continueOn()
  else if (action === 'weeks') void playSeveral()
  else if (action === 'goto') goingTo.value = true
  else if (action === 'customize') customizing.value = true
  else if (action === 'news') router.push({ name: 'news' })
  else if (action === 'help') help.open(props.screen === 'game' ? 'help' : `screen:${props.screen}`)
  else if (action === 'resetHelp') void help.resetSeen()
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
    <PixelDialog :open="goingTo" title="Go To" @close="goingTo = false">
      <nav class="places">
        <button v-for="d in destinations" :key="d.name" :class="{ here: d.name === screen }" :aria-current="d.name === screen ? 'page' : undefined" @click="jump(d.name)">{{ d.title }}</button>
      </nav>
      <template #footer>
        <button class="btn" @click="goingTo = false">Close</button>
      </template>
    </PixelDialog>
    <PixelDialog :open="customizing" title="Customize" @close="customizing = false">
      <nav class="places">
        <button @click="router.push({ name: 'customize-teams' })">Change AI Teams</button>
        <button @click="customizing = false; jump('team-settings')">Your Team</button>
      </nav>
      <template #footer>
        <button class="btn" @click="customizing = false">Close</button>
      </template>
    </PixelDialog>
    <template v-if="$slots.bar" #bar><slot name="bar" /></template>
  </MainScreen>
</template>

<style scoped>
.places { display: grid; max-height: 65vh; overflow-y: auto; }
.places button { min-height: 42px; padding: 8px 4px; border: 0; border-top: 1px solid var(--panel-light); background: none; color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
.places button:first-child { border-top: 0; }
.places .here { color: var(--accent); }
</style>
