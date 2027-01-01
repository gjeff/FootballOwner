import { TAKEOVER_CONTRACTS } from '@/data/acquisition'
import type { GameState } from '@/types/game'
import { playerSalary, relativePlayerValue } from '../finance/salaries'
import { positionPay } from '../labor/market'
import { leagueReferenceCapability } from '../league/universe/ratings'
import { createRng } from '../util/rng'
import { interpolate } from '../util/interpolate'
import { DRAFT } from '@/data/acquisition'
import { ENTRY_AGE } from '@/data/talent'
import { optionRule } from '../rules/rules'
import { keyedRng } from '../staff/staff'
import { applySalaryLimits, contractYears, guaranteeRule } from './contracts'

/**
 * An established league's existing contracts (Player Acquisition §9, existing-league start):
 * each rostered player is under a contract signed in an earlier year, priced at the league's
 * standard pay for his actual quality with some noise, and a term that may already be partly
 * served. Seeded before the first Start of League Year, so its books, the salary reference and
 * the players' expectations (Into the Future §6, option a) all see the payroll that exists.
 */
export function seedTakeoverContracts(s: GameState): GameState {
  const rng = createRng(s.rngState)
  const year = s.clock.leagueYear
  const reference = leagueReferenceCapability(s)
  const scale = positionPay(s)
  const players = s.players.map((p) => {
    if (!p.teamId || p.contract) return p
    const salary = applySalaryLimits(s, playerSalary(s, p, 50) * (scale[p.position] ?? 1) * Math.exp(rng.normal(0, TAKEOVER_CONTRACTS.salarySd)))
    const term = contractYears(s, p.teamId, p, relativePlayerValue(p, reference), 70)
    const served = rng.int(0, term - 1)
    return { ...p, contract: { salary, startYear: year - served, endYear: year - served + term - 1, guarantee: guaranteeRule(s) } }
  })
  return { ...s, players, rngState: rng.state() }
}

/** The same contracts, each raised or lowered alike so they add up to this much a year (TAKEOVER_CONTRACTS.revenueShare). */
export function scaleTakeoverContracts(s: GameState, payroll: number): GameState {
  const now = s.players.reduce((t, p) => t + (p.teamId ? (p.contract?.salary ?? 0) : 0), 0)
  if (now <= 0 || payroll <= 0) return s
  return { ...s, players: s.players.map((p) => (p.teamId && p.contract ? { ...p, contract: { ...p.contract, salary: applySalaryLimits(s, (p.contract.salary * payroll) / now) } } : p)) }
}

/**
 * An established league's first Draft (§9): the newcomers in the starting population (unsigned,
 * no professional seasons, at most the usual entry age) are that year's draft class.
 */
export function markFirstDraftClass(s: GameState): GameState {
  const year = s.clock.leagueYear
  const entryAge = Math.ceil(interpolate(ENTRY_AGE.mean, year) + interpolate(ENTRY_AGE.sd, year))
  return {
    ...s,
    players: s.players.map((p) => (!p.teamId && p.seasons === 0 && p.lastContractYear === null && year - p.birthYear <= entryAge ? { ...p, entryYear: year } : p)),
  }
}

/**
 * A brand-new league's first Draft (Jeff, Dec 17): its players all start unsigned, so without a
 * class set aside they'd be gone in the first Free Agency and nobody would be left to draft. An
 * ordinary year's rookies at each position, drawn at random from those of the usual entry age.
 * Nothing to do where the starting rulebook has no Draft.
 */
export function markFoundingDraftClass(s: GameState): GameState {
  if (optionRule(s, 'DRAFT_FORMAT', 'None') === 'None') return s
  const year = s.clock.leagueYear
  const [mean, sd] = [interpolate(ENTRY_AGE.mean, year), interpolate(ENTRY_AGE.sd, year)]
  const usual = s.players.filter((p) => !p.teamId && Math.abs(year - p.birthYear - mean) <= 2 * sd)
  const chosen = new Set<string>()
  for (const [position, perTeam] of Object.entries(s.league.universe.roster)) {
    const n = Math.ceil(s.franchises.length * (perTeam ?? 0) * DRAFT.foundingClass)
    const drawn = usual.filter((p) => p.position === position).map((p) => ({ id: p.id, k: keyedRng(s.rngState, p.id, 'first-class').next() })).sort((a, b) => a.k - b.k)
    for (const x of drawn.slice(0, n)) chosen.add(x.id)
  }
  return { ...s, players: s.players.map((p) => (chosen.has(p.id) ? { ...p, entryYear: year } : p)) }
}
