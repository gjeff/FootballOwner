import { MEDIA_CATEGORIES } from '@/data/finance'
import { firstNamesFor, SURNAMES } from '@/data/names'
import { PROPOSAL_TEXT, type Speaker } from '@/data/rules/proposalText'
import type { Franchise, GameState, RuleVoice } from '@/types/game'
import type { Player, Position } from '@/types/people'
import { POSITION_NAMES } from '../events/context'
import { hasInnovation } from '../events/innovations'
import { teamFullName } from '../league/teamNames'
import { lookRng } from '../scouting/perception'
import { gmOf, headCoachOf } from '../staff/staff'
import type { Rng } from '../util/rng'

// Who argues for and against a rule proposal (Jeff, Dec 16: named people in the league). Coaches,
// general managers and players are the league's own, picked to suit the quote; people around the
// game (a doctor, a sportswriter) are made up, and the same ones turn up again for about ten
// years. Draws from its own stream, so the rest of the game is unaffected.

type Voice = RuleVoice & { kind: Speaker }

/** Who backs a proposal, as the list and the news name them. */
const GROUPS: Partial<Record<Speaker, string>> = {
  coach: 'Coaches', gm: 'Owners', doctor: 'Physicians', writer: 'Sportswriters', fan: 'Fans', broadcaster: 'Broadcasters', official: 'Officials', inventor: 'Equipment Makers', politician: 'Politicians',
}
export const groupOf = (v: Voice) => GROUPS[v.kind] ?? 'Players'

/** Positions that can speak for another where the league has none (two-way football, no kickers). */
const STAND_INS: Partial<Record<Speaker, Position[]>> = {
  QB: ['QB'], RB: ['RB'], WR: ['WR', 'TE', 'RB'], OL: ['OL'], DL: ['DL', 'EDGE', 'OL'], LB: ['LB', 'RB'], DB: ['DB', 'RB'], K: ['K', 'QB', 'RB'],
}
/** He is one of this many best-known players who could say it. */
const BEST_KNOWN = 8

function player(s: GameState, kind: Speaker, rng: Rng, not: Voice | null): Voice | null {
  const signed = s.players.filter((p) => p.teamId && p.teamId !== not?.teamId && p.id !== not?.playerId)
  const byFame = (ps: Player[]) => [...ps].sort((a, b) => b.fame - a.fame || (a.id < b.id ? -1 : 1)).slice(0, BEST_KNOWN)
  let pool: Player[] = []
  for (const pos of STAND_INS[kind] ?? []) if (!pool.length) pool = byFame(signed.filter((p) => p.position === pos))
  if (!pool.length) pool = byFame(signed)
  if (!pool.length) return null
  const p = rng.pick(pool)
  const team = s.franchises.find((f) => f.id === p.teamId)
  return { kind, name: `${p.firstName} ${p.lastName}`, role: `${POSITION_NAMES[p.position] ?? 'player'}, ${team ? teamFullName(team) : ''}`, playerId: p.id, teamId: p.teamId! }
}

function employee(s: GameState, kind: 'coach' | 'gm', rng: Rng, not: Voice | null): Voice | null {
  const holders = s.franchises.flatMap((f): { f: Franchise; name: string }[] => {
    const e = kind === 'coach' ? headCoachOf(s, f.id) : gmOf(s, f.id)
    return e && f.id !== not?.teamId ? [{ f, name: `${e.firstName} ${e.lastName}` }] : []
  })
  if (!holders.length) return null
  const { f, name } = rng.pick(holders)
  return { kind, name, role: `${kind === 'coach' ? 'head coach' : 'general manager'}, ${teamFullName(f)}`, teamId: f.id }
}

/** Someone around the game, from one of the league's cities. */
function outsider(s: GameState, kind: Speaker, rng: Rng, not: Voice | null): Voice {
  // Nobody broadcasts football before radio does.
  if (kind === 'broadcaster' && !hasInnovation(s, 'RADIO_FOOTBALL')) kind = 'writer'
  const team = rng.pick(s.franchises.filter((f) => f.id !== not?.teamId))
  const decade = Math.floor(s.clock.leagueYear / 10)
  const own = lookRng('voice', s.league.name, kind, team.cityId, decade)
  const name = `${own.pick(firstNamesFor(s.clock.leagueYear))} ${own.pickWeighted(SURNAMES)}`
  const paper = own.pick(MEDIA_CATEGORIES.find((c) => c.id === 'newspaper')!.outlets)
  const role: Partial<Record<Speaker, string>> = {
    doctor: `physician, ${team.name}`, writer: `sportswriter, ${team.name} ${paper}`, fan: `fan, ${team.name}`, broadcaster: `broadcaster, ${team.name}`,
    official: 'league official', inventor: 'equipment maker', politician: `congressman, ${team.name}`,
  }
  return { kind, name: kind === 'doctor' ? `Dr. ${name}` : name, role: role[kind] ?? '', teamId: team.id }
}

function speaker(s: GameState, kind: Speaker, rng: Rng, not: Voice | null): Voice {
  const found =
    kind === 'coach' || kind === 'gm' ? employee(s, kind, rng, not)
    : kind === 'player' || kind in STAND_INS ? player(s, kind, rng, not)
    : outsider(s, kind, rng, not)
  return found ?? outsider(s, 'writer', rng, not)
}

/** The two people arguing over a proposal. The same proposal always finds the same two while the league stands as it does. */
export function voicesFor(s: GameState, proposalId: string, templateId: string): { for: Voice; against: Voice } {
  const [forKind, againstKind] = PROPOSAL_TEXT[templateId]?.by ?? ['writer', 'fan']
  const rng = lookRng('voices', proposalId)
  const pro = speaker(s, forKind, rng, null)
  return { for: pro, against: speaker(s, againstKind, rng, pro) }
}
