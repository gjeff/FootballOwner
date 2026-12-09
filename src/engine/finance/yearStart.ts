import { getEra } from '@/data/eras'
import { BASE, INITIAL_CREDIT, MEDIA_CATEGORIES, OWNER_ARCHETYPES } from '@/data/finance'
import type { Franchise, GameState } from '@/types/game'
import type { FranchiseFinances } from '@/types/finance'
import { createRng, type Rng } from '../util/rng'
import { borrowingRateFor } from './credit'
import { baseRate } from './economy'
import { agreementEnds, generateOpportunities, respond, scoreOffer } from './media'
import { aiPolicies, pickArchetype, policyNorms } from './policies'
import { estimateYear, foundingCapacity } from './estimators'
import { zeroExpenses, zeroRevenue } from './projection'
import { assetValue, franchiseValueOf } from './valuation'
import { stadiumName } from '../league/teamNames'
import { projectLeague } from './league/projection'
import { lockLeagueExpectations } from './league/yearStart'

export function foundFranchise(s: GameState, team: Franchise, rng: Rng): FranchiseFinances {
  const isUser = team.id === s.userFranchiseId
  const owner = isUser ? null : pickArchetype(rng)
  // AI owners start from the era's standard capital, give or take; the player's is the
  // Initial Franchise Capital set at Create League (difficulty-scaled by default).
  const eraCapital = getEra(s.league.foundedYear).initialCapital
  const cash = isUser ? s.options.finances.initialCapital : Math.round((eraCapital * rng.bell(100, 25, 50, 160)) / 100)
  const enclosed = false // no roofs in the early eras; a stadium project decides this later
  const stadium = {
    name: stadiumName(team, enclosed, rng),
    enclosed,
    capacity: foundingCapacity(s, team),
    quality: isUser ? BASE.stadiumQuality : rng.bell(BASE.stadiumQuality, 8, 20, 70),
  }
  const creditRating = INITIAL_CREDIT[s.options.difficulty]
  return {
    year: s.clock.leagueYear,
    cash,
    beginningCash: cash,
    franchiseValue: franchiseValueOf(assetValue(s, stadium), cash),
    creditRating,
    borrowingRate: borrowingRateFor(baseRate(s), creditRating),
    policies: owner ? aiPolicies(s.clock.leagueYear, owner, rng) : policyNorms(s.clock.leagueYear),
    stadium,
    expected: null,
    actual: { revenue: zeroRevenue(), expenses: zeroExpenses() },
    gamesProcessed: 0,
    capitalInvestments: 0,
    closed: false,
    media: { agreements: [], opportunities: [] },
    history: [],
    owner,
  }
}

/** Carry a closed year's position into the new league year. */
function rollOver(s: GameState, fin: FranchiseFinances): FranchiseFinances {
  return {
    ...fin,
    year: s.clock.leagueYear,
    beginningCash: fin.cash,
    borrowingRate: borrowingRateFor(baseRate(s), fin.creditRating),
    expected: null,
    actual: { revenue: zeroRevenue(), expenses: zeroExpenses() },
    gamesProcessed: 0,
    capitalInvestments: 0,
    closed: false,
    media: { agreements: fin.media.agreements.filter((a) => agreementEnds(a) >= s.clock.leagueYear), opportunities: [] },
  }
}

/** AI owners answer their media offers straight away, each in character. */
function aiDecideMedia(s: GameState, fin: FranchiseFinances): FranchiseFinances {
  if (!fin.owner) return fin
  const temperament = OWNER_ARCHETYPES[fin.owner]
  let next = fin
  for (const opp of fin.media.opportunities) {
    const def = MEDIA_CATEGORIES.find((c) => c.id === opp.category)
    const typical = def?.typicalAmount ?? 1
    const ranked = [...opp.offers].sort((a, b) => scoreOffer(b, temperament.popularityWeight, typical) - scoreOffer(a, temperament.popularityWeight, typical))
    const best = ranked[0]
    const worthIt = best && scoreOffer(best, temperament.popularityWeight, typical) > 0
    next = respond(next, s.clock.leagueYear, opp.id, worthIt ? best.id : null)
  }
  return next
}

/**
 * Start of League Year background step. Founds finances for new franchises and rolls closed
 * years forward: borrowing rate, fresh tracking, media offers. Safe to run twice.
 */
export function startFinancialYear(state: GameState): GameState {
  const rng = createRng(state.rngState)
  const finances: Record<string, FranchiseFinances> = { ...state.finances }

  for (const team of state.franchises) {
    const existing = finances[team.id]
    let fin: FranchiseFinances
    if (!existing) fin = foundFranchise(state, team, rng)
    else if (existing.year < state.clock.leagueYear && existing.closed) fin = rollOver(state, existing)
    else continue // already set up for this year

    const opportunities = generateOpportunities(state, team.id, fin, rng)
    // AI owners answer at the end of the phase, after the player has had the chance to sign an
    // exclusive league deal that would withdraw these.
    finances[team.id] = { ...fin, media: { ...fin.media, opportunities } }
  }

  return { ...state, finances, rngState: rng.state() }
}

/**
 * Start of League Year results step. AI owners answer their media offers; then the owners'
 * choices for the year are made, so the full-year projections become the Expected Annual
 * reference (League line included). Unanswered offers lapse.
 */
export function lockFinancialExpectations(state: GameState): GameState {
  const decided: Record<string, FranchiseFinances> = {}
  for (const [teamId, fin] of Object.entries(state.finances)) decided[teamId] = aiDecideMedia(state, fin)
  const s: GameState = { ...state, finances: decided }

  const league = projectLeague(s)
  const finances: Record<string, FranchiseFinances> = {}
  for (const [teamId, fin] of Object.entries(decided)) {
    const estimate = fin.expected ? null : estimateYear(s, teamId)
    const distribution = league?.distributions[teamId] ?? 0
    finances[teamId] = {
      ...fin,
      expected:
        fin.expected ??
        (estimate ? { revenue: { ...estimate.revenue, league: estimate.revenue.league + distribution }, expenses: estimate.expenses } : null),
      media: { ...fin.media, opportunities: [] },
    }
  }
  return lockLeagueExpectations({ ...s, finances })
}
