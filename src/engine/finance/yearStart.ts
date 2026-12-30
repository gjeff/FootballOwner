import { takeoverSetupOf } from '../league/defaults'
import { getCity } from '@/data/cities'
import { getEra } from '@/data/eras'
import { BASE, INITIAL_CREDIT, MEDIA_CATEGORIES, OWNER_ARCHETYPES, TAKEOVER_MEDIA, TAKEOVER_STADIUM } from '@/data/finance'
import type { Franchise, GameState } from '@/types/game'
import type { FranchiseFinances, MediaAgreement, OwnerArchetype, RoofType, Stadium } from '@/types/finance'
import { TAKEOVER_CONDITION, TAKEOVER_VENUES } from '@/data/stadium'
import { aiFoundingChoice, availableTech, endExpiredNaming, foundingOptions, rentFor } from '../stadium/stadium'
import { financing, newLoan } from '../stadium/loans'
import { createRng, type Rng } from '../util/rng'
import { borrowingRateFor } from './credit'
import { baseRate } from './economy'
import { agreementEnds, generateOpportunities, respond, scoreOffer, typicalLocalAmount } from './media'
import { aiPolicies, pickArchetype, policyNorms } from './policies'
import { baseGameDemand, estimateYear } from './estimators'
import { zeroExpenses, zeroRevenue } from './projection'
import { assetValue, franchiseValueOf } from './valuation'
import { stadiumName } from '../league/teamNames'
import { groupsByLevel } from '../world/fans'
import { projectLeague } from './league/projection'
import { lockLeagueExpectations } from './league/yearStart'

/**
 * A founding franchise's venue (Stadium & Facilities §5): one of the generated options, sized to
 * its expected crowd. The player's is his New Game choice (the local grounds when he made none);
 * an AI owner chooses in character. Returns the venue and what it cost to build, if anything.
 */
function foundingStadium(s: GameState, team: Franchise, isUser: boolean, owner: OwnerArchetype | null, cash: number): { stadium: Stadium; cost: number } {
  const options = foundingOptions(s, team, s.clock.leagueYear, baseGameDemand(s, team))
  const choice = isUser ? (options.find((o) => o.id === s.options.stadiumOption) ?? options[0]!) : aiFoundingChoice(owner, options, cash)
  return { stadium: choice.stadium, cost: choice.cost }
}

/**
 * An established franchise's stadium (Into the Future §7.4): capacity on a log scale of the league
 * fans around the city, a roof more likely where the weather is harsh, quality for its age; owned
 * or leased, year built, surface and lights by era (Stadium & Facilities §2).
 */
export function takeoverStadium(s: GameState, team: Franchise, rng: Rng): Stadium {
  const T = TAKEOVER_STADIUM
  const levels = groupsByLevel(s.world, team.cityId)
  const fans = (level: 'metro' | 'market') => levels[level].reduce((t, e) => t + e.group.population * e.group.leagueFanPct, 0)
  const around = fans('metro') + T.marketWeight * fans('market')
  const setup = takeoverSetupOf(s)!
  const { low, high } = setup.stadiumFans ?? T.fans
  const t = Math.min(1, Math.max(0, Math.log(Math.max(1, around) / low) / Math.log(high / low)))
  const { min, max } = setup.stadiumCapacity
  const raw = min + t * (max - min) + rng.normal(0, T.capacity.noise)
  const capacity = Math.round(Math.min(max, Math.max(min, raw)) / 100) * 100
  const climate = s.world.cities[team.cityId]?.climateType ?? 'temperateContinental'
  const covered = rng.next() < (T.roofChance[climate] ?? 0.15) * (setup.roofScale ?? 1)
  const tech = availableTech(s)
  const roof: RoofType = !covered ? 'outdoor' : tech.retractable && rng.next() < 0.5 ? 'retractable' : 'enclosed'
  const quality = rng.bell(T.quality.mean, T.quality.sd, T.quality.min, T.quality.max)
  const V = TAKEOVER_VENUES[s.league.foundedYear] ?? TAKEOVER_VENUES[2026]!
  const ownership = rng.next() < V.owned ? 'owned' : 'rented'
  // Domes have artificial turf; open stadiums have it once turf exists, in the era's share.
  const surface = tech.turf && (roof !== 'outdoor' || rng.next() < V.turf) ? 'turf' : 'grass'
  const C = TAKEOVER_CONDITION
  const year = s.clock.leagueYear
  return {
    name: stadiumName(team, roof !== 'outdoor', rng), yearBuilt: rng.int(...V.built), ownership, capacity,
    condition: rng.bell(C.mean, C.sd, C.min, C.max), quality, roof, surface, lights: tech.lights,
    annualRent: ownership === 'rented' ? rentFor(s, year, capacity, quality) : 0, naming: null,
  }
}

/** The local radio deal an established franchise already has (Into the Future §7.3), at today's typical value. */
function takeoverRadio(s: GameState, team: Franchise, rng: Rng): MediaAgreement[] {
  const def = MEDIA_CATEGORIES.find((c) => c.id === 'radio')
  if (!def) return []
  const { remaining, elapsed } = TAKEOVER_MEDIA.localRadio
  const left = rng.int(...remaining)
  const run = rng.int(...elapsed)
  const year = s.clock.leagueYear
  return [{
    id: `media-${team.id}-${year - run}-radio`, category: 'radio', organization: `${getCity(team.cityId).name} ${rng.pick(def.outlets)}`,
    startYear: year - run, duration: run + left, annualAmount: Math.round(typicalLocalAmount(s, team.id, def) / 5) * 5,
    reach: 'regional', popularity: 'high',
  }]
}

export function foundFranchise(s: GameState, team: Franchise, rng: Rng): FranchiseFinances {
  const isUser = team.id === s.userFranchiseId
  const owner = isUser ? null : pickArchetype(rng)
  // AI owners start from the era's standard capital, give or take; the player's is the
  // Initial Franchise Capital set at Create League (difficulty-scaled by default). An established
  // franchise starts the same way: no inherited debt, so nobody pays interest in year one.
  const era = getEra(s.league.foundedYear)
  const eraCapital = era.initialCapital
  const capital = isUser ? s.options.finances.initialCapital : Math.round((eraCapital * rng.bell(100, 25, 50, 160)) / 100)
  // An existing league's franchises inherit their venues; where the era has no takeover setup
  // (an existing league in 1890 or 1920), each owner chose from the founding options.
  const takeover = !!takeoverSetupOf(s) && s.clock.leagueYear === s.league.foundedYear
  // A venue built at setup is paid for out of the starting money; a stadium loan covers the rest.
  const { stadium, cost: built } = takeover ? { stadium: takeoverStadium(s, team, rng), cost: 0 } : foundingStadium(s, team, isUser, owner, capital)
  const creditRating = INITIAL_CREDIT[s.options.difficulty]
  const pay = financing({ cash: capital }, built)
  const cash = capital - pay.cash
  return {
    year: s.clock.leagueYear,
    cash,
    beginningCash: capital,
    franchiseValue: franchiseValueOf(assetValue(s, stadium), cash, pay.loan),
    creditRating,
    borrowingRate: borrowingRateFor(baseRate(s), creditRating),
    policies: owner ? aiPolicies(s.clock.leagueYear, owner, rng) : policyNorms(s.clock.leagueYear),
    stadium,
    expected: null,
    actual: { revenue: zeroRevenue(), expenses: zeroExpenses() },
    gamesProcessed: 0,
    capitalInvestments: built,
    ...(pay.loan ? { stadiumLoans: [newLoan(s, { creditRating }, pay.loan)] } : {}),
    closed: false,
    media: { agreements: takeover ? takeoverRadio(s, team, rng) : [], opportunities: [] },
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
    stadium: endExpiredNaming(fin.stadium, s.clock.leagueYear),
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
