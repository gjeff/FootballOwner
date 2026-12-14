import type { Phase } from '@/types/game'

// What a Game Week is called where the owner sees it (Jeff, Dec 14): preseason weeks, regular
// season weeks, playoff rounds (numbered from the first, so a bye still leaves "Round 2"), and
// the championship game.

export function weekName(phase: Phase, week: number | null): string {
  if (phase === 'Preseason') return `Pre-Season Week ${week ?? ''}`.trim()
  if (phase === 'Playoffs') return `Round ${week ?? ''}`.trim()
  if (phase === 'Championship') return 'Championship Game'
  return `Week ${week ?? ''}`.trim()
}

/** "Weeks", "Rounds" for a count of what's left in the phase. */
export const weeksWord = (phase: Phase, n: number) => (phase === 'Playoffs' ? (n === 1 ? 'Round' : 'Rounds') : n === 1 ? 'Week' : 'Weeks')
