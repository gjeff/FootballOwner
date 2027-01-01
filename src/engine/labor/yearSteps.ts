import { TAKEOVER_CONTRACTS } from '@/data/acquisition'
import { scaleTakeoverContracts } from '../acquisition/takeover'
import { isExistingLeague } from '../league/defaults'
import { BARGAINING_POWER_AT_START, EXPECTED_SHARE_AT_START } from '@/data/labor'
import { estimateLeagueYear, franchiseEstimates } from '../finance/league/projection'
import { projectConsolidated, shareOf } from './consolidated'
import type { GameState } from '@/types/game'
import type { LaborSnapshot, LaborState, LeagueFinances } from '@/types/league'
import { interpolate } from '../util/interpolate'
import { createRng } from '../util/rng'
import { averageHappiness, updateHappiness } from './happiness'
import { computeSalaryReference } from './market'
import { evolveExpectedShare, stepRelations, targetRelations } from './relations'
import { driftBargainingPower, fadeLostTrust } from './conditions'

// Player & Labor Relations background steps (§25). Annual for now: Game Week updates and
// strikes arrive with Gameplay. Player organization is a league event (UNIONIZATION).

/**
 * A new league's labor position, from its start year. Relations and happiness are seeded later.
 * `collectiveAction`: players are already organized, i.e. the event happened before the start.
 * Bargaining Power at the start year already includes that history; in play, the event adds its own.
 */
export function foundLabor(year: number, collectiveAction: boolean): LaborState {
  return {
    relations: 50,
    bargainingPower: Math.round(interpolate(BARGAINING_POWER_AT_START, year)),
    expectedShare: Math.round(interpolate(EXPECTED_SHARE_AT_START, year) * 1000) / 1000,
    collectiveAction,
    evolvedYear: year,
    updatedYear: year - 1,
    salaryReference: null,
    strike: null,
    strikes: [],
    strikeGames: {},
    withheldPay: {},
    lostTrust: { persistent: 0, temporary: 0 },
  }
}

const withLabor = (s: GameState, lf: LeagueFinances, labor: LaborState): GameState => ({ ...s, leagueFinances: { ...lf, labor } })

/**
 * Start of League Year, after the franchises' books are open: evolve expectations from last
 * year's results (once per year), then set the year's salary reference. In a brand-new league,
 * every player starts at his target happiness and Labor Relations at its target, so nobody
 * begins in trouble. Safe to run twice.
 */
export function startLaborYear(s: GameState): GameState {
  const lf = s.leagueFinances
  if (!lf || lf.labor.salaryReference?.year === s.clock.leagueYear) return s
  const founding = lf.labor.salaryReference === null

  let labor = lf.labor
  if (labor.evolvedYear < s.clock.leagueYear) {
    labor = fadeLostTrust({ ...labor, expectedShare: evolveExpectedShare(s, labor), evolvedYear: s.clock.leagueYear, withheldPay: {} })
    // Professionalization: last year's reference pay against what workers earn (§10.5, §24).
    const pay = labor.salaryReference?.averageSalary ?? 0
    if (pay > 0 && s.economy.nationalEarnings > 0) labor = driftBargainingPower(labor, pay / s.economy.nationalEarnings)
  }
  // (Later: background Bargaining Power changes, labor events, rule opportunities.)

  let next = withLabor(s, lf, labor)
  // A takeover league starts with players expecting the share they already get (Into the Future
  // §6, option a), so labor isn't under pressure in year one. It then evolves as usual.
  if (founding && isExistingLeague(s)) {
    if (TAKEOVER_CONTRACTS.revenueShare > 0) next = scaleTakeoverContracts(next, (computeSalaryReference(next, 1)?.projectedRevenue ?? 0) * TAKEOVER_CONTRACTS.revenueShare)
    // Measured with a provisional reference in place, so the salary floor and cap (which use its
    // projected revenue) count toward what players already get.
    const measured = withLabor(next, lf, { ...labor, salaryReference: computeSalaryReference(next, labor.expectedShare) })
    const estimates = franchiseEstimates(measured)
    const share = shareOf(projectConsolidated(measured, estimates, estimateLeagueYear(measured, lf, estimates)))
    if (share !== null) {
      labor = { ...labor, expectedShare: Math.round(share * 1000) / 1000 }
      next = withLabor(next, lf, labor)
    }
  }
  labor = { ...labor, salaryReference: computeSalaryReference(next, labor.expectedShare) }
  next = withLabor(next, lf, labor)
  if (!founding) return next

  const rng = createRng(next.rngState)
  next = { ...next, players: updateHappiness(next, rng, { seed: true }), rngState: rng.state() }
  return withLabor(next, lf, { ...labor, relations: targetRelations(next).target })
}

/**
 * A brand-new league's players sign in its first Free Agency (Player Acquisition §9), after the
 * Start of League Year: once rosters are complete, before the preseason, every contracted player
 * starts at his target happiness and Labor Relations at its target, so nobody begins in trouble.
 * Only in the founding year, and only if the Start of League Year had nobody to seed.
 */
export function seedFoundingLabor(s: GameState): GameState {
  const lf = s.leagueFinances
  if (!lf || s.clock.leagueYear !== s.league.foundedYear || isExistingLeague(s)) return s
  const rng = createRng(s.rngState)
  const next = { ...s, players: updateHappiness(s, rng, { seed: true }), rngState: rng.state() }
  return withLabor(next, lf, { ...lf.labor, relations: targetRelations(next).target })
}

/**
 * Refresh the salary reference after the player's Start of League Year decisions, before the
 * acquisition phases use it. Recalculates only; expectations are never evolved again (§25.1).
 */
export function refreshSalaryReference(s: GameState): GameState {
  const lf = s.leagueFinances
  if (!lf || lf.labor.salaryReference?.year !== s.clock.leagueYear) return s
  return withLabor(s, lf, { ...lf.labor, salaryReference: computeSalaryReference(s, lf.labor.expectedShare) })
}

export function laborSnapshot(s: GameState, labor: LaborState): LaborSnapshot {
  return {
    relations: labor.relations,
    averageHappiness: Math.round(averageHappiness(s.players) * 10) / 10,
    bargainingPower: labor.bargainingPower,
    expectedShare: labor.expectedShare,
    referenceSalary: labor.salaryReference?.averageSalary ?? 0,
  }
}

/**
 * End of the year, after the books close (so this year's pay and results are known): players
 * react to the season they were paid for, Labor Relations moves toward its target, and the
 * year's record gets the final labor values. Stands in for Game Week updates. Once per year.
 */
export function closeLaborYear(s: GameState): GameState {
  const lf = s.leagueFinances
  if (!lf || !lf.closed || lf.year !== s.clock.leagueYear || lf.labor.updatedYear >= s.clock.leagueYear) return s

  const rng = createRng(s.rngState)
  let next: GameState = { ...s, players: updateHappiness(s, rng), rngState: rng.state() }
  const labor = { ...lf.labor, relations: stepRelations(lf.labor.relations, targetRelations(next).target), updatedYear: s.clock.leagueYear }
  const history = lf.history.map((r) => (r.year === s.clock.leagueYear ? { ...r, labor: laborSnapshot(next, labor) } : r))
  next = { ...next, leagueFinances: { ...lf, labor, history } }
  return next
}
