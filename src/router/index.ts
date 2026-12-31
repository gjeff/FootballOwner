import { createRouter, createWebHashHistory, type RouteRecordRaw } from 'vue-router'
import { useGameStore } from '@/stores/game'
import { useNewGameStore } from '@/stores/newGame'

const routes: RouteRecordRaw[] = [
  { path: '/', name: 'entry', component: () => import('../views/entry/EntryScreen.vue') },

  { path: '/new-game/year', name: 'new-game-year', component: () => import('../views/new-game/NewGameYear.vue') },
  { path: '/new-game/league', name: 'new-game-league', component: () => import('../views/new-game/NewGameLeague.vue') },
  { path: '/new-game/city', name: 'new-game-city', component: () => import('../views/new-game/NewGameCity.vue') },
  { path: '/new-game/teams', name: 'new-game-teams', component: () => import('../views/new-game/NewGameTeams.vue') },
  { path: '/new-game/team', name: 'new-game-team', meta: { needsTeam: true }, component: () => import('../views/new-game/NewGameTeam.vue') },
  { path: '/new-game/stadium', name: 'new-game-stadium', meta: { needsCity: true }, component: () => import('../views/new-game/NewGameStadium.vue') },
  { path: '/new-game/rules', name: 'new-game-rules', meta: { needsCity: true }, component: () => import('../views/new-game/NewGameRules.vue') },
  { path: '/new-game/options', name: 'new-game-options', meta: { needsCity: true }, component: () => import('../views/new-game/NewGameOptions.vue') },
  { path: '/new-game/review', name: 'new-game-review', meta: { needsCity: true }, component: () => import('../views/new-game/NewGameReview.vue') },

  { path: '/game', name: 'game', meta: { needsGame: true }, component: () => import('../views/game/GameHome.vue') },
  { path: '/game/day/:gameId?', name: 'game-day', meta: { needsGame: true }, component: () => import('../views/game/GameDay.vue') },
  { path: '/game/weeks', name: 'game-weeks', meta: { needsGame: true }, component: () => import('../views/game/PlayWeeks.vue') },
  { path: '/game/review', name: 'review', meta: { needsGame: true }, component: () => import('../views/game/ReviewScreen.vue') },
  { path: '/game/progress', name: 'progress', meta: { needsGame: true }, component: () => import('../views/game/ProgressScreen.vue') },
  { path: '/game/training-camp', name: 'training-camp', meta: { needsGame: true }, component: () => import('../views/game/TrainingCamp.vue') },
  { path: '/game/awards', name: 'awards', meta: { needsGame: true }, component: () => import('../views/game/AwardsScreen.vue') },
  { path: '/game/team-settings', name: 'team-settings', meta: { needsGame: true }, component: () => import('../views/settings/TeamSettings.vue') },
  { path: '/game/customize/teams', name: 'customize-teams', meta: { needsGame: true }, component: () => import('../views/settings/CustomizeTeams.vue') },
  { path: '/game/staff', name: 'staff', meta: { needsGame: true }, component: () => import('../views/staff/StaffScreen.vue') },
  { path: '/game/roster', name: 'roster', meta: { needsGame: true }, component: () => import('../views/roster/RosterScreen.vue') },
  { path: '/game/franchise-finances', name: 'franchise-finances', meta: { needsGame: true }, component: () => import('../views/finances/FranchiseFinances.vue') },
  { path: '/game/stadium', name: 'stadium', meta: { needsGame: true }, component: () => import('../views/stadium/StadiumScreen.vue') },
  { path: '/game/league-finances', name: 'league-finances', meta: { needsGame: true }, component: () => import('../views/finances/LeagueFinances.vue') },
  { path: '/game/league-rules', name: 'league-rules', meta: { needsGame: true }, component: () => import('../views/rules/LeagueRules.vue') },
  { path: '/game/leaders', name: 'league-leaders', meta: { needsGame: true }, component: () => import('../views/league/LeagueLeaders.vue') },
  { path: '/game/standings', name: 'league-standings', meta: { needsGame: true }, component: () => import('../views/league/LeagueStandings.vue') },
  { path: '/game/expansion', name: 'league-expansion', meta: { needsGame: true }, component: () => import('../views/league/LeagueExpansion.vue') },
  { path: '/game/expansion/setup', name: 'expansion-setup', meta: { needsGame: true }, component: () => import('../views/league/ExpansionSetup.vue') },
  { path: '/game/expansion/cities', name: 'expansion-cities', meta: { needsGame: true }, component: () => import('../views/league/ExpansionCities.vue') },
  { path: '/game/expansion/protect', name: 'expansion-protect', meta: { needsGame: true }, component: () => import('../views/league/ProtectPlayers.vue') },
  { path: '/game/location/:teamId', name: 'location', meta: { needsGame: true }, component: () => import('../views/league/LocationScreen.vue') },
  { path: '/news', name: 'news', meta: { needsGame: true }, component: () => import('../views/news/NewsScreen.vue') },
]

if (import.meta.env.DEV) {
  routes.push({ path: '/dev/ui-kit', name: 'dev-ui-kit', component: () => import('../views/dev/UiKit.vue') })
}

// Hash history: works from file:// inside a Capacitor WebView with no server rewrites.
// A new screen opens at its top, not wherever the last one was scrolled to; Back returns to its place.
const router = createRouter({ history: createWebHashHistory(), routes, scrollBehavior: (_to, _from, saved) => saved ?? { top: 0 } })

router.beforeEach(async (to) => {
  const draft = useNewGameStore()
  // Everything after the League step depends on the league type, which has no default.
  if (to.path.startsWith('/new-game/') && to.name !== 'new-game-year' && to.name !== 'new-game-league' && !draft.leagueType) return { name: 'new-game-league' }
  // A new league needs its city; an existing league needs the team he picked.
  if (to.meta.needsTeam && !draft.teamId) return { name: 'new-game-teams' }
  if (to.meta.needsCity && !draft.existing && !draft.cityId) return { name: 'new-game-city' }
  if (to.meta.needsCity && draft.existing && !draft.teamId && to.name !== 'new-game-options') return { name: 'new-game-teams' }
  if (to.meta.needsGame) {
    const game = useGameStore()
    if (!(await game.continueGame())) return { name: 'entry' }
  }
})

export default router
