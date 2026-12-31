import type { GameState, Phase } from '@/types/game'
import type { Player, PlayerMove } from '@/types/people'
import { formatSalary } from '@/utils/format'
import { weekName } from '@/utils/weekLabel'

// How a player came to his club (Player Card, Contract tab; Jeff, Dec 28), and where he was before.

const WEEKLY: string[] = ['Preseason', 'RegularSeason', 'Playoffs', 'Championship'] satisfies Phase[]
const teamName = (s: GameState, id: string | undefined) => [...s.franchises, ...s.foldedFranchises].find((f) => f.id === id)?.name ?? 'another club'
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`

/** "Week 4, 1982", or just the year outside the season. */
const when = (m: PlayerMove) => (m.week && WEEKLY.includes(m.phase) ? `${weekName(m.phase as Phase, m.week)}, ${m.year}` : String(m.year))

function moveText(s: GameState, p: Player, m: PlayerMove, by: boolean): string {
  const club = by ? ` by ${teamName(s, m.teamId)}` : ''
  if (m.how === 'draft') return draftText(s, p, by)
  if (m.how === 'trade') return by ? `Traded from ${teamName(s, m.from)} to ${teamName(s, m.teamId)}, ${when(m)}` : `Acquired via trade with ${teamName(s, m.from)}, ${when(m)}`
  if (m.how === 'expansion') return by ? `Chosen from ${teamName(s, m.from)} by ${teamName(s, m.teamId)} in the ${m.year} Expansion Draft` : `Chosen from ${teamName(s, m.from)} in the ${m.year} Expansion Draft`
  const pay = m.salary ? ` for ${formatSalary(m.salary)} a year` : ''
  if (m.phase === 'FreeAgency') return `${by ? 'Signed' : 'Acquired'} in Free Agency${club}, ${m.year},${pay}`.replace(/,$/, '')
  return `Signed as a free agent${club}, ${when(m)},${pay}`.replace(/,$/, '')
}

function draftText(s: GameState, p: Player, by: boolean): string {
  const d = p.drafted
  if (!d) return 'Drafted'
  return `Drafted${by ? ` by ${teamName(s, d.teamId)}` : ''} ${ordinal(d.round)} round, ${d.pick ? `pick #${d.pick} (#${d.overall} overall)` : `#${d.overall} overall`}, in ${d.year}`
}

/** How he joined the club he's with now (null for a free agent), then his earlier moves, latest first. */
export function acquisitionOf(s: GameState, p: Player): { current: string | null; earlier: string[] } {
  const moves = p.moves ?? []
  const last = moves.at(-1)
  const known = !!p.teamId && last?.teamId === p.teamId
  const draftedHere = !moves.length && p.drafted?.teamId === p.teamId
  const current = !p.teamId ? null : known ? moveText(s, p, last!, false) : draftedHere ? draftText(s, p, false) : 'With the club since before its records began'
  const before = (known ? moves.slice(0, -1) : moves).map((m) => moveText(s, p, m, true)).reverse()
  // Drafted before moves were recorded.
  if (p.drafted && !draftedHere && !moves.some((m) => m.how === 'draft')) before.push(draftText(s, p, true))
  return { current, earlier: before }
}
