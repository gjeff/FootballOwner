import { useRouter } from 'vue-router'
import type { AdvanceRequest } from '@/types/calendar'
import { useAttentionStore } from '@/stores/attention'
import { useGameStore } from '@/stores/game'
import { gameToShow } from './watch'

/** Weeks the owner asked to play in a row. Taken once by that screen, so reloading it never plays more. */
let weeksAsked = 0
export function takeWeeksAsked(): number {
  const n = weeksAsked
  weeksAsked = 0
  return n
}

/** Play Next X Weeks (Jeff, Dec 28): opens the screen that plays them one at a time. False when required decisions come first. */
export function usePlayWeeks() {
  const router = useRouter()
  const store = useGameStore()
  const attention = useAttentionStore()
  return async function playWeeks(count: number): Promise<boolean> {
    if (store.game.decisions.some((d) => d.mandatory)) {
      attention.request()
      return false
    }
    attention.clear()
    weeksAsked = count
    await router.push({ name: 'game-weeks' })
    return true
  }
}

/**
 * Advance and go to what comes next (Jeff, Dec 15): Play Week opens the game, whose Done leads to
 * the Week in Review; a week without a game to show, or a phase, goes straight to its review.
 * Simulated weeks (developer tools) stay on the Overview.
 */
export function useAdvance() {
  const router = useRouter()
  const store = useGameStore()
  const attention = useAttentionStore()

  /** False when required decisions stopped it before it started. */
  return async function go(request: AdvanceRequest): Promise<boolean> {
    if (store.game.decisions.some((d) => d.mandatory)) {
      attention.request()
      return false
    }
    attention.clear()
    const week = store.game.season?.lastWeek?.key
    const awards = store.game.awards?.length ?? 0
    const camp = store.game.trainingCamp?.report?.year
    const review = store.game.review?.key
    const outcome = await store.advance(request)
    if (!outcome) return true
    if (outcome.stop.reason === 'gameOver') {
      await router.push({ name: 'entry' })
      return true
    }
    const watch = request.kind === 'playWeek' && store.game.season?.lastWeek?.key !== week ? gameToShow(store.game) : null
    const simulated = request.kind === 'simWeek' || request.kind === 'weeks'
    if (watch) await router.push({ name: 'game-day', params: { gameId: watch }, query: { autoplay: '1', review: '1' } })
    // Camp is over: how it went (Jeff, Dec 30).
    else if (!simulated && request.kind === 'endOfPhase' && store.game.trainingCamp?.report && store.game.trainingCamp.report.year !== camp) await router.push({ name: 'training-camp' })
    // The season is over: its awards first, then the review if there is one (Jeff, Dec 29).
    else if (!simulated && (store.game.awards?.length ?? 0) > awards && store.game.clock.phase === 'EndOfLeagueYear') await router.push({ name: 'awards', query: store.game.review?.key !== review ? { review: '1' } : {} })
    else if (!simulated && store.game.review && store.game.review.key !== review) await router.push({ name: 'review' })
    else {
      if (outcome.stop.reason === 'decision') attention.request('New things need your attention.')
      if (router.currentRoute.value.name !== 'game') await router.push({ name: 'game' })
    }
    return true
  }
}
