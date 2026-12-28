import type { GameState } from '@/types/game'
import type { Position } from '@/types/people'
import type { Evaluator, OrganizationView } from '@/types/scouting'
import { positionLabel } from '../league/positions'
import { startersFor, viewFor } from './perception'
import { rosterRows, type RosterRow, type RosterSide } from './rosterView'

// The roster before and after a proposal (Jeff, Dec 28): a trade, a signing, a draft pick, a
// renewal or a cut, so the owner can see who would step in before he decides. Nothing here changes
// the game. A newcomer is shown as his staff see him today: what his new coaches would make of him
// up close is only found out by signing him.

export interface RosterProposal {
  /** What it is, for the heading. */
  title: string
  /** Players who would join him. */
  incoming: string[]
  /** Players who would leave. */
  outgoing: string[]
  /** A renewal: he is on the roster now but gone unless he signs, so Before is without him. */
  renewal?: boolean
}

/** What the proposal does to one player's place. */
export type PlaceChange = 'joins' | 'leaves' | 'starts' | 'benched' | 'up' | 'down'

export interface PreviewRow extends RosterRow {
  /** His place at his position: "RB1". On special teams, the job he'd do. */
  place: string
  change: PlaceChange | null
  /** The place he has on the other side of the proposal, when it's different. */
  other: string | null
}

export interface PositionChange {
  position: Position
  label: string
  /** The starters' average value, before and after; null with nobody there. */
  before: number | null
  after: number | null
  /** Starting spots nobody would fill. */
  open: number
}

export interface RosterPreview {
  before: PreviewRow[]
  after: PreviewRow[]
  positions: PositionChange[]
}

/** The game with these players moved on or off the owner's roster, for looking at only. */
function moved(s: GameState, teamId: string, join: string[], leave: string[]): GameState {
  const joining = new Set(join)
  const leaving = new Set(leave)
  const views = { ...s.scouting.views[teamId] }
  for (const id of join) {
    const p = s.players.find((x) => x.id === id)
    if (!p || p.teamId === teamId) continue
    // Today's opinion stands in for the reports only his own staff could write.
    const known: OrganizationView = viewFor(s, views, teamId, p)
    const best = known.gm ?? known.coach ?? known.scout!
    views[id] = { ...known, gm: known.gm ?? best, coach: known.coach ?? best }
  }
  return {
    ...s,
    players: s.players.map((p) => (joining.has(p.id) ? { ...p, teamId } : leaving.has(p.id) ? { ...p, teamId: null } : p)),
    scouting: { ...s.scouting, views: { ...s.scouting.views, [teamId]: views } },
  }
}

const mean = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null)

export function rosterPreview(s: GameState, teamId: string, proposal: RosterProposal, who: Evaluator, side: RosterSide): RosterPreview {
  const now = proposal.renewal ? moved(s, teamId, [], proposal.incoming) : s
  const then = proposal.renewal ? s : moved(s, teamId, proposal.incoming, proposal.outgoing)
  // His place at the position, in the evaluator's order.
  const placed = (rows: RosterRow[]) => {
    const n = new Map<string, number>()
    return rows.map((r) => {
      const label = positionLabel(s, r.position)
      const rank = (n.get(r.position) ?? 0) + 1
      n.set(r.position, rank)
      return { r, rank, place: side === 'st' ? (r.duty ?? 'Reserve') : `${label}${rank}` }
    })
  }
  const a = placed(rosterRows(now, teamId, who, side))
  const b = placed(rosterRows(then, teamId, who, side))
  const was = new Map(a.map((x) => [x.r.id, x]))
  const will = new Map(b.map((x) => [x.r.id, x]))
  const compare = (x: (typeof a)[number], other: (typeof a)[number] | undefined, after: boolean): PreviewRow => {
    const row = { ...x.r, place: x.place, other: other && other.place !== x.place ? other.place : null }
    if (!other) return { ...row, change: after ? 'joins' : 'leaves' }
    const [from, to] = after ? [other, x] : [x, other]
    const change = !from.r.starter && to.r.starter ? 'starts' : from.r.starter && !to.r.starter ? 'benched' : side === 'st' || from.rank === to.rank ? null : to.rank < from.rank ? 'up' : 'down'
    return { ...row, change }
  }
  const before = a.map((x) => compare(x, will.get(x.r.id), false))
  const after = b.map((x) => compare(x, was.get(x.r.id), true))

  const touched = [...new Set([...before, ...after].filter((r) => r.change).map((r) => r.position))]
  const starters = startersFor(s)
  const positions = side === 'st' ? [] : touched.map((position): PositionChange => {
    const top = (rows: PreviewRow[]) => rows.filter((r) => r.position === position && r.starter).map((r) => r.value)
    return { position, label: positionLabel(s, position), before: mean(top(before)), after: mean(top(after)), open: Math.max(0, starters[position] - top(after).length) }
  })
  return { before, after, positions }
}
