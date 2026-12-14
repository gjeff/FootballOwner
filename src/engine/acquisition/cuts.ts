import { IMPORTANCE } from '@/data/acquisition'
import type { AcquisitionOption } from '@/types/acquisition'
import type { GameState, PendingDecision } from '@/types/game'
import type { Player } from '@/types/people'
import type { Evaluator } from '@/types/scouting'
import { INVOLVEMENT_LIMITS } from '../league/difficulty'
import { isAvailable, today } from '../league/availability'
import { deciderOf, evaluatorsOf, organizationalValue, viewFor } from '../scouting/perception'
import { acquisitionFor, positionsOf, regularTemplate, releasePlayer, releaseTotal } from './contracts'
import { pricing } from './pricing'
import { ageThresholds } from '../talent/thresholds'

// Final preseason cuts (Player Acquisition §8): down to the exact regular-season composition.
// The GM decides with more input than usual from the head coach, recomputing after each release,
// and weighs what a release still costs under the contract's guarantee. Cuts the GM and coach
// disagree about, or that involve a notable player, come to the owner within his own allowance
// (Jeff, Dec 13: its own counter, at the Free Agency preset level).

const KIND = 'importantRelease'
/** The GM's weight in the combined view; the head coach has the rest. */
const GM_SHARE = 0.6
/** Value points per average salary of guaranteed money a release would still owe. */
const SUNK_COST_POINTS = 1.5

interface Ranked {
  p: Player
  score: number
  gm: number
  coach: number
}

/** Players at the position, worst first, by the GM's and head coach's combined view. */
function ranking(s: GameState, teamId: string, players: Player[]): Ranked[] {
  const views = { ...s.scouting.views[teamId] }
  const have = evaluatorsOf(s, teamId)
  const lead: Evaluator = have.includes('gm') ? 'gm' : deciderOf(s, teamId)
  const second: Evaluator = have.includes('coach') ? 'coach' : lead
  const average = pricing(s).average
  return players
    .map((p) => {
      const v = viewFor(s, views, teamId, p, true)
      views[p.id] = v
      const gm = organizationalValue(s, teamId, p, v, lead)
      const coach = organizationalValue(s, teamId, p, v, second)
      const sunk = (releaseTotal(s, p) / Math.max(1, average)) * SUNK_COST_POINTS
      return { p, gm, coach, score: GM_SHARE * gm + (1 - GM_SHARE) * coach + sunk }
    })
    .sort((a, b) => a.score - b.score)
}

const limit = (s: GameState) => INVOLVEMENT_LIMITS[s.options.personnelInvolvement?.freeAgency ?? 'standard']

/** Whether the cut deserves the owner's attention: disagreement, a notable player or real money. */
function important(s: GameState, ranked: Ranked[]): boolean {
  const average = pricing(s).average
  const worst = ranked[0]!
  const coachWorst = [...ranked].sort((a, b) => a.coach - b.coach)[0]!
  const gmWorst = [...ranked].sort((a, b) => a.gm - b.gm)[0]!
  const disagree = coachWorst.p.id !== gmWorst.p.id && Math.abs(coachWorst.coach - gmWorst.coach) + Math.abs(coachWorst.gm - gmWorst.gm) >= IMPORTANCE.cutDisagreement
  const notable = worst.p.fame >= IMPORTANCE.fame || (worst.p.contract?.salary ?? 0) >= IMPORTANCE.salaryShare * average
  return disagree || notable
}

function cutOption(s: GameState, r: Ranked, staffLow: { gm: boolean; coach: boolean }): AcquisitionOption {
  const age = s.clock.leagueYear - r.p.birthYear
  const pros: string[] = []
  const cons: string[] = []
  if (staffLow.gm) pros.push('GM would cut him')
  if (staffLow.coach) pros.push('Head coach would cut him')
  if (age >= ageThresholds(s, r.p.position).decline) pros.push('Past his prime')
  const owed = releaseTotal(s, r.p)
  if (owed > 0) cons.push('Guaranteed money still owed')
  if (r.p.fame >= IMPORTANCE.fame) cons.push('Popular with fans')
  if (age < ageThresholds(s, r.p.position).peak) cons.push('Still improving')
  return { playerId: r.p.id, kind: 'release', salary: owed, years: 0, guarantee: r.p.contract?.guarantee ?? 'Game-by-Game', pros, cons }
}

/** Cut every franchise to the regular-season template, stopping for the owner's important cuts. */
export function finalCuts(s: GameState, opts: { delegated?: boolean } = {}): GameState {
  if (s.decisions.some((d) => d.kind === KIND)) return s
  const at = today(s)
  for (const f of s.franchises) {
    for (const [position, n] of positionsOf(regularTemplate(s))) {
      for (let guard = 0; guard < 200; guard++) {
        const here = s.players.filter((p) => p.teamId === f.id && p.position === position && isAvailable(p, at))
        if (here.length <= n) break
        const ranked = ranking(s, f.id, here)
        const a = acquisitionFor(s)
        if (f.id === s.userFranchiseId && !opts.delegated && a.used.cuts < limit(s) && important(s, ranked)) {
          const gmLow = [...ranked].sort((x, y) => x.gm - y.gm)[0]!.p.id
          const coachLow = [...ranked].sort((x, y) => x.coach - y.coach)[0]!.p.id
          const shown = ranked.slice(0, Math.min(IMPORTANCE.maxOptions - 1, here.length - n + 2))
          const options = shown.map((r) => cutOption(s, r, { gm: r.p.id === gmLow, coach: r.p.id === coachLow }))
          const id = `cut-${s.clock.leagueYear}-${a.used.cuts + 1}`
          const decision: PendingDecision = {
            id, kind: KIND, mandatory: true, createdOn: at,
            refs: { franchiseId: f.id, position, suggestedId: ranked[0]!.p.id, cuts: String(here.length - n) },
          }
          return { ...s, decisions: [...s.decisions, decision], acquisition: { ...a, offers: { ...a.offers, [id]: options } } }
        }
        s = releasePlayer(s, ranked[0]!.p.id)
      }
    }
  }
  return s
}

/** The owner picks whom to release; the remaining cuts carry on. */
export function resolveCut(s: GameState, decisionId: string, playerId: string): GameState {
  const d = s.decisions.find((x) => x.id === decisionId)
  if (!d || d.kind !== KIND) return s
  const a = acquisitionFor(s)
  if (!(a.offers[decisionId] ?? []).some((o) => o.playerId === playerId)) return s
  const { [decisionId]: _done, ...offers } = a.offers
  let next: GameState = { ...s, decisions: s.decisions.filter((x) => x.id !== decisionId), acquisition: { ...a, offers, used: { ...a.used, cuts: a.used.cuts + 1 } } }
  next = releasePlayer(next, playerId)
  return finalCuts(next)
}

export const CUT_DECISION = KIND
