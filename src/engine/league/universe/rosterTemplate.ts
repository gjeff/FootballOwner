import type { GameState } from '@/types/game'
import type { Position } from '@/types/people'

// STAND-IN until GM roster construction (Coaching & GM design): when Max Roster Size changes,
// the league's roster template is rescaled in proportion, every position keeping at least one
// player. Hiring and releases then follow the template as they already do.

export function resizeRosterTemplate(s: GameState): GameState {
  const target = s.rules.enacted.MAX_ROSTER_SIZE
  const roster = s.league.universe.roster
  const entries = Object.entries(roster).filter((e): e is [Position, number] => typeof e[1] === 'number')
  const current = entries.reduce((t, [, n]) => t + n, 0)
  if (typeof target !== 'number' || !entries.length || target === current) return s
  const scaled = entries.map(([pos, n]) => ({ pos, exact: (n * target) / current }))
  const counts = new Map(scaled.map((e) => [e.pos, Math.max(1, Math.floor(e.exact))]))
  let left = target - [...counts.values()].reduce((t, n) => t + n, 0)
  // Largest remainders take the spare places; trim the largest groups if the minimums overshot.
  const byRemainder = [...scaled].sort((a, b) => (b.exact % 1) - (a.exact % 1))
  for (let i = 0; left > 0; i = (i + 1) % byRemainder.length, left--) {
    const pos = byRemainder[i]!.pos
    counts.set(pos, counts.get(pos)! + 1)
  }
  while (left < 0) {
    const [pos] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]!
    counts.set(pos, counts.get(pos)! - 1)
    left++
  }
  const next = Object.fromEntries(entries.map(([pos]) => [pos, counts.get(pos)!])) as typeof roster
  return { ...s, league: { ...s.league, universe: { ...s.league.universe, roster: next } } }
}
