import { FOOTBALL_EDUCATION_DEFAULT } from '@/data/league'
import type { GameState } from '@/types/game'
import type { LeagueFinances } from '@/types/league'
import { createRng } from '../../util/rng'
import { leagueAgreementEnds, generateLeagueOpportunities } from './media'
import { franchiseEstimates, estimateLeagueYear, zeroLeagueExpenses, zeroLeagueRevenue } from './projection'
import { computeShares } from './shares'
import { foundLabor } from '../../labor/yearSteps'
import { numberRule, optionRule } from '../../rules/rules'
import type { DistributionMethod } from '@/types/league'

const METHODS: Record<string, DistributionMethod> = {
  Equal: 'equal',
  Revenue: 'revenue',
  Wins: 'wins',
  Value: 'value',
  // STAND-IN: the catalog's Financial Assistance (separate surplus and deficit weights, bounded
  // formula still to calibrate) isn't built; the closest existing method stands in.
  'Financial Assistance': 'inverseRevenue',
}

/** The financial rules in force, frozen into the league's books for the year (Rules §5). */
function financialRules(s: GameState) {
  return {
    revenueSharing: numberRule(s, 'REVENUE_SHARING', 0) / 100,
    distributionMethod: METHODS[optionRule(s, 'DISTRIBUTION_METHOD', 'Equal')] ?? 'equal',
  }
}

function foundLeague(s: GameState): LeagueFinances {
  return {
    year: s.clock.leagueYear,
    cash: 0,
    expected: null,
    actual: { revenue: zeroLeagueRevenue(), expenses: zeroLeagueExpenses() },
    gamesProcessed: 0,
    closed: false,
    marketing: 50,
    footballEducation: FOOTBALL_EDUCATION_DEFAULT,
    ...financialRules(s),
    shares: computeShares(s, financialRules(s).distributionMethod),
    media: { agreements: [], opportunities: [] },
    labor: foundLabor(s.clock.leagueYear, !!s.events.completed.PLAYERS_ASSOCIATION_FORMED),
    failures: [],
    history: [],
  }
}

/**
 * Start of League Year background step, before the franchises' own. Founds the league's books
 * or rolls a closed year forward: expired deals, fixed distribution shares,
 * league media proposals. Safe to run twice. Runs after the rules changes take effect, so the
 * year's revenue sharing and distribution method are the ones just enacted.
 */
export function startLeagueYear(state: GameState): GameState {
  const existing = state.leagueFinances
  if (existing && !(existing.closed && existing.year < state.clock.leagueYear)) return state

  const rng = createRng(state.rngState)
  let lf: LeagueFinances
  if (!existing) lf = foundLeague(state)
  else {
    lf = {
      ...existing,
      year: state.clock.leagueYear,
      cash: 0,
      expected: null,
      actual: { revenue: zeroLeagueRevenue(), expenses: zeroLeagueExpenses() },
      gamesProcessed: 0,
      closed: false,
      ...financialRules(state),
      shares: computeShares(state, financialRules(state).distributionMethod),
      media: { agreements: existing.media.agreements.filter((a) => leagueAgreementEnds(a) >= state.clock.leagueYear), opportunities: [] },
    }
  }
  lf = { ...lf, media: { ...lf.media, opportunities: generateLeagueOpportunities(state, lf, rng) } }
  return { ...state, leagueFinances: lf, rngState: rng.state() }
}

/** Shares are fixed for the year, but the franchises taking part can change before it starts. */
export function refreshShares(state: GameState): GameState {
  const lf = state.leagueFinances
  if (!lf) return state
  return { ...state, leagueFinances: { ...lf, shares: computeShares(state, lf.distributionMethod) } }
}

/** Start of League Year results: lock the league's expectations. Unanswered proposals lapse. */
export function lockLeagueExpectations(state: GameState): GameState {
  const lf = state.leagueFinances
  if (!lf) return state
  const expected = lf.expected ?? estimateLeagueYear(state, lf, franchiseEstimates(state))
  return { ...state, leagueFinances: { ...lf, expected, media: { ...lf.media, opportunities: [] } } }
}
