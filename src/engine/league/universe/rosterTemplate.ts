import type { GameState } from '@/types/game'
import type { Position } from '@/types/people'

// The league's regular-season positional counts. Treated as the league rule for positional
// composition (Player Acquisition §8; Jeff, Dec 13): no per-position catalog rules. When Max
// Roster Size changes, the template is rescaled in proportion, every position keeping at least
// one player.

type Template = Partial<Record<Position, number>>

/** Rescale a positional template to `target` players: largest remainders take the spare places. */
export function scaleTemplate(roster: Template, target: number): Template {
  const entries = Object.entries(roster).filter((e): e is [Position, number] => typeof e[1] === 'number')
  const current = entries.reduce((t, [, n]) => t + n, 0)
  if (!entries.length || target === current || current <= 0) return roster
  const scaled = entries.map(([pos, n]) => ({ pos, exact: (n * target) / current }))
  const counts = new Map(scaled.map((e) => [e.pos, Math.max(1, Math.floor(e.exact))]))
  let left = target - [...counts.values()].reduce((t, n) => t + n, 0)
  const byRemainder = [...scaled].sort((a, b) => (b.exact % 1) - (a.exact % 1))
  for (let i = 0; left > 0; i = (i + 1) % byRemainder.length, left--) {
    const pos = byRemainder[i]!.pos
    counts.set(pos, counts.get(pos)! + 1)
  }
  // Trim the largest groups if the minimums overshot.
  while (left < 0) {
    const [pos] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]!
    counts.set(pos, counts.get(pos)! - 1)
    left++
  }
  return Object.fromEntries(entries.map(([pos]) => [pos, counts.get(pos)!])) as Template
}

export function resizeRosterTemplate(s: GameState): GameState {
  const target = s.rules.enacted.MAX_ROSTER_SIZE
  const roster = s.league.universe.roster
  const current = Object.values(roster).reduce((t, n) => t + (n ?? 0), 0)
  if (typeof target !== 'number' || target === current) return s
  return { ...s, league: { ...s.league, universe: { ...s.league.universe, roster: scaleTemplate(roster, target) } } }
}
