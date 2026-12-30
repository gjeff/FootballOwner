import { takeoverSetupOf } from '../../league/defaults'
import { FOOTBALL_EDUCATION_DEFAULT } from '@/data/league'
import type { GameState } from '@/types/game'
import type { LeagueFinances } from '@/types/league'
import { createRng } from '../../util/rng'
import { EXCLUSIVE_PREMIUM, OPEN_DISCOUNT, leagueAgreementEnds, generateLeagueOpportunities, typicalLeagueAmount } from './media'
import { MEDIA_CATEGORIES } from '@/data/finance'
import type { LeagueMediaAgreement } from '@/types/league'
import type { Rng } from '../../util/rng'
import { franchiseEstimates, estimateLeagueYear, zeroLeagueExpenses, zeroLeagueRevenue } from './projection'
import { computeShares, METHODS } from './shares'
import { foundLabor } from '../../labor/yearSteps'
import { numberRule, optionRule } from '../../rules/rules'

/** The financial rules in force, frozen into the league's books for the year (Rules §5). */
function financialRules(s: GameState) {
  return {
    revenueSharing: numberRule(s, 'REVENUE_SHARING', 0) / 100,
    distributionMethod: METHODS[optionRule(s, 'DISTRIBUTION_METHOD', 'Equal')] ?? 'equal',
  }
}

/**
 * The league-wide deals already running when a takeover league starts (Into the Future §7.2):
 * typical values for today's audience, expiring in stages.
 */
function takeoverAgreements(s: GameState, rng: Rng): LeagueMediaAgreement[] {
  const year = s.clock.leagueYear
  return (takeoverSetupOf(s)?.media ?? []).flatMap((d) => {
    const def = MEDIA_CATEGORIES.find((c) => c.id === d.category)
    if (!def?.league) return []
    const startYear = year + d.endsIn - d.duration + 1
    const deal: LeagueMediaAgreement = {
      id: `league-media-${startYear}-${d.category}`, category: d.category, organization: rng.pick(def.league.networks),
      startYear, duration: d.duration, exclusive: d.exclusive, popularity: d.exclusive ? 'high' : 'moderate',
      annualAmount: Math.round((typicalLeagueAmount(s, d.category) * (d.exclusive ? EXCLUSIVE_PREMIUM : OPEN_DISCOUNT)) / 10) * 10,
    }
    return leagueAgreementEnds(deal) >= year ? [deal] : []
  })
}

function foundLeague(s: GameState, rng: Rng): LeagueFinances {
  const takeover = !!takeoverSetupOf(s)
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
    media: { agreements: takeover ? takeoverAgreements(s, rng) : [], opportunities: [] },
    labor: foundLabor(s.clock.leagueYear, !!s.events.completed.UNIONIZATION),
    failures: [],
    history: [],
  }
}

/**
 * Start of League Year background step, before the franchises' own. Founds the league's books
 * or rolls a closed year forward: expired deals, fixed distribution shares,
 * league media proposals. Safe to run twice. Revenue sharing and the distribution method are
 * last year's until the owner is done with the New Year (`refreshFinancialRules`).
 */
export function startLeagueYear(state: GameState): GameState {
  const existing = state.leagueFinances
  if (existing && !(existing.closed && existing.year < state.clock.leagueYear)) return state

  const rng = createRng(state.rngState)
  let lf: LeagueFinances
  if (!existing) lf = foundLeague(state, rng)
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

/** The New Year is over and its rule changes are in: this year's money follows them. */
export function refreshFinancialRules(state: GameState): GameState {
  const lf = state.leagueFinances
  if (!lf || lf.closed || lf.year !== state.clock.leagueYear) return state
  const rules = financialRules(state)
  if (rules.revenueSharing === lf.revenueSharing && rules.distributionMethod === lf.distributionMethod) return state
  return refreshShares({ ...state, leagueFinances: { ...lf, ...rules } })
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
