import { TAKEOVER_CONTRACTS } from '@/data/acquisition'
import type { GameState } from '@/types/game'
import { playerSalary, relativePlayerValue } from '../finance/salaries'
import { leagueReferenceCapability } from '../league/universe/ratings'
import { createRng } from '../util/rng'
import { interpolate } from '../util/interpolate'
import { ENTRY_AGE } from '@/data/talent'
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
  const players = s.players.map((p) => {
    if (!p.teamId || p.contract) return p
    const salary = applySalaryLimits(s, playerSalary(s, p, 50) * Math.exp(rng.normal(0, TAKEOVER_CONTRACTS.salarySd)))
    const term = contractYears(s, p.teamId, p, relativePlayerValue(p, reference), 70)
    const served = rng.int(0, term - 1)
    return { ...p, contract: { salary, startYear: year - served, endYear: year - served + term - 1, guarantee: guaranteeRule(s) } }
  })
  return { ...s, players, rngState: rng.state() }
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
