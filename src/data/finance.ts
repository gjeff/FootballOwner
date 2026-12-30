import type { Anchor } from '../engine/util/interpolate'
import type {
  CreditRating,
  FinancialPolicies,
  MediaCategory,
  OwnerArchetype,
  PolicyKey,
} from '../types/finance'
import type { Difficulty } from '../types/game'

// Every number in this file is a tuning placeholder. Guesses, meant to be adjusted.

// ---- Converting baselines to this year's money (see engine/finance/economy.ts) ----

export const MARKET = {
  /** How strongly local spending (ticket prices, concessions) follows real income. */
  spendingElasticity: 0.8,
  /** How strongly pay follows real income. 1 = in step with the economy's wages. */
  wageElasticity: 1,
  /** A market fan (outside the home metro) is worth this much of a metro fan to media and sponsors. */
  marketAudienceWeight: 0.3,
}


/**
 * PROVISIONAL (Into the Future §7.3–7.4): an established franchise's stadium and books at a
 * takeover start. Capacity runs across the era's `TakeoverSetup.stadiumCapacity` range on a log scale of the league
 * fans around the city (metro plus `marketWeight` of the rest of the market), between the two
 * `fans` anchors; roofs by climate; quality stands in for stadium age.
 */
export const TAKEOVER_STADIUM = {
  /** Capacity noise; the era's `TakeoverSetup.stadiumCapacity` sets the range (2026: 61,000–82,000). */
  capacity: { noise: 3_000 },
  /** Default scale of nearby league fans for the capacity range; an era can set its own (`TakeoverSetup.stadiumFans`). */
  fans: { low: 500_000, high: 8_000_000 },
  marketWeight: 0.3,
  roofChance: {
    northernContinental: 0.35, temperateContinental: 0.15, hotHumid: 0.5, hotDry: 0.5, southernTemperate: 0.25,
    mountain: 0.1, pacificNorthwest: 0.1, mediterranean: 0.1, semiAridContinental: 0.25,
  } as Record<string, number>,
  quality: { mean: 65, sd: 12, min: 40, max: 90 },
}

/**
 * PROVISIONAL (Into the Future §7.3): each established franchise's local radio deal when a takeover
 * league starts. The league-wide deals already running are the era's (`TakeoverSetup.media`).
 */
export const TAKEOVER_MEDIA = {
  /** Each franchise's local radio deal: years left including this one, and years already run. */
  localRadio: { remaining: [1, 5] as [number, number], elapsed: [0, 3] as [number, number] },
}

/** Franchise value = earnings / (base rate + this premium), within limits. */
export const VALUATION = { riskPremium: 0.1, minMultiple: 4, maxMultiple: 25 }

/**
 * Stadium loans (Jeff, Dec 30). PROVISIONAL. The building secures them, so they cost less than
 * ordinary debt, the rate never moves, and lenders judge them lightly.
 */
export const STADIUM_LOAN = {
  years: 30,
  /** Over the economy's base rate: this share of the rating's risk premium, up to `maxPremium`. */
  premiumShare: 0.5,
  maxPremium: 0.01,
  /** How much a dollar still owed on a stadium counts against the rating, next to a dollar of ordinary debt. */
  creditWeight: 0.25,
  /** An AI owner puts cash beyond this share of a year's spending toward the loan. */
  aiReserve: 0.25,
}

/** Positive cash earns this fraction of the franchise's borrowing rate (Demographics §6.4). */
export const INVESTMENT_RETURN_FACTOR = 0.5

// ---- Real-terms baselines, in 2000 dollars at 2000 prosperity ----

export const BASE = {
  ticketPrice: 52,            // market price of a seat; times local spending power
  priceElasticity: 1.5,       // >1: raising prices loses fans faster than it gains dollars
  stadiumQuality: 45,
  otherRevenuePerFan: 4.2,    // concessions, programs; times local spending power
  playerSalary: 32_000,       // season pay for an average (overall 50) player; times wages
  scoutingAtMax: 96_000,      // scouting spend at budget 100; spending curve; times wages
  coachingSupportMax: 2_000_000, // PROVISIONAL (approved): assistants, analysts, conditioning at budget 100; spending curve; times wages
  facilitiesPerSeat: 7.7,     // standard upkeep per seat per year; inflation only
  travelPerMile: 3.52,        // whole team, one way, at a Travel Cost Index of 100; times the index and inflation
  otherFixed: 4_800,          // insurance, office, sundries; inflation only
  seatAssetValue: 38.5,       // replacement value of a seat at quality 50; inflation only
  marketingPerResident: 0.187, // standard (50) franchise marketing per metro resident; times local spending power
}

/**
 * PROVISIONAL (approved Dec 2026): the shared spending curve for Scouting, Coaching Support and
 * Football Education. Spend = maximum × (setting / 100)^exponent × inflation × prosperity. A
 * squared curve leaves fine steps for small early-era investments.
 */
export const SPENDING_CURVE_EXPONENT = 2

/** Fraction of a budget's maximum spent at a 0-100 setting. */
export const spendingCurve = (setting: number) => (Math.min(100, Math.max(0, setting)) / 100) ** SPENDING_CURVE_EXPONENT

/**
 * PROVISIONAL (Dec 2026 tuning): organizational overhead relative to the modern (1950+) level.
 * Early franchises were small operations, so named staff salaries, stadium upkeep, office and
 * insurance, and league administration start at half the modern scale. Discretionary budgets
 * (Coaching Support, Scouting, marketing, Football Education) are not affected. Set so a
 * standard 1890 franchise loses roughly $500-$1,000 a year under unchanged conditions.
 */
export const ERA_OVERHEAD: Anchor[] = [[1890, 0.5], [1920, 0.75], [1950, 1]]

/** What the average owner does. The player starts here; AI owners vary around it. */
export const POLICY_NORMS: Record<PolicyKey, Anchor[]> = {
  ticketPricing: [[1890, 50]],
  playerCompensation: [[1890, 40], [1950, 50]],
  stadiumFacilities: [[1890, 50]],
  marketing: [[1890, 50]],
}

/** Year-one credit rating, before there is any history to judge. */
export const INITIAL_CREDIT: Record<Difficulty, CreditRating> = {
  easy: 'AA',
  normal: 'A',
  hard: 'BBB',
  custom: 'A',
}

/** Added to the economy's base rate. */
export const RISK_PREMIUM: Record<CreditRating, number> = {
  AAA: 0.005, AA: 0.01, A: 0.015, BBB: 0.025, BB: 0.04, B: 0.06, CCC: 0.09, CC: 0.12, C: 0.16, D: 0.2,
}

export const CREDIT_DESCRIPTIONS: Record<CreditRating, string> = {
  AAA: 'Exceptional financial health',
  AA: 'Very strong financial health',
  A: 'Strong financial health',
  BBB: 'Stable financial position',
  BB: 'Elevated financial risk',
  B: 'Significant financial risk',
  CCC: 'Severe financial distress',
  CC: 'Critical financial distress',
  C: 'Near bankruptcy',
  D: 'Bankruptcy-level financial condition',
}

// ---- AI owners ----

interface Archetype {
  weight: number
  /** Offsets from the league norm. */
  offsets: FinancialPolicies
  spread: number
  /** How much an owner values popularity over money when weighing media offers. */
  popularityWeight: number
}

const zero: FinancialPolicies = { ticketPricing: 0, playerCompensation: 0, stadiumFacilities: 0, marketing: 0 }

export const OWNER_ARCHETYPES: Record<OwnerArchetype, Archetype> = {
  shrewd: { weight: 2, offsets: { ...zero, ticketPricing: -8, stadiumFacilities: 5, marketing: 5 }, spread: 4, popularityWeight: 1 },
  steady: { weight: 3, offsets: zero, spread: 6, popularityWeight: 0.6 },
  bigSpender: { weight: 2, offsets: { ticketPricing: 5, playerCompensation: 20, stadiumFacilities: 20, marketing: 20 }, spread: 8, popularityWeight: 0.8 },
  pennyPincher: { weight: 2, offsets: { ticketPricing: 20, playerCompensation: -25, stadiumFacilities: -30, marketing: -30 }, spread: 8, popularityWeight: 0.1 },
  reckless: { weight: 1, offsets: { ticketPricing: 35, playerCompensation: 40, stadiumFacilities: 45, marketing: 40 }, spread: 12, popularityWeight: 0.3 },
}

// ---- Local media ----

export interface MediaCategoryDef {
  id: MediaCategory
  label: string
  /** The innovation that makes this kind of deal possible (Events & News §14.3). */
  innovation: string
  /** Chance per year that an opportunity appears while no agreement is active. */
  offerChance: number
  /** Annual value of a typical deal per 1,000 local football fans, in 2000 dollars at 2000
   *  spending power; negative means it costs the franchise. */
  typicalAmount: number
  headline: string
  blurb: string
  outlets: string[]
  /** League-wide deals for this type. Absent: the league can't sell this type. */
  league?: {
    /** Annual value per franchise per 1,000 football fans nationally, in 2000 dollars. */
    typicalPerTeam: number
    /** Chance per year that proposals appear while no league deal is active. */
    offerChance: number
    headline: string
    blurb: string
    networks: string[]
  }
}

export const MEDIA_CATEGORIES: MediaCategoryDef[] = [
  {
    id: 'newspaper', label: 'Newspaper', innovation: 'NEWSPAPER_SPORTS_PAGES', offerChance: 0.7, typicalAmount: -73,
    headline: 'Newspaper Coverage',
    blurb: 'Local papers want to cover your games. Paying for a reporter to travel with the team costs money but builds a following.',
    outlets: ['Gazette', 'Herald', 'Daily News', 'Courier', 'Evening Post', 'Repository', 'Tribune', 'Leader'],
  },
  {
    id: 'radio', label: 'Radio', innovation: 'RADIO_FOOTBALL', offerChance: 0.5, typicalAmount: 547,
    headline: 'Local Radio Broadcasting Agreement',
    blurb: 'Local radio stations have expressed interest in broadcasting your games.',
    outlets: ['Radio Network', 'Sports Radio', 'Broadcasting Company'],
    league: {
      typicalPerTeam: 2.78, offerChance: 0.6,
      headline: 'League Radio Broadcasting',
      blurb: 'Radio networks want to carry league games across their stations.',
      networks: ['National Radio Network', 'American Broadcasting Company', 'Mutual Radio', 'Continental Network'],
    },
  },
  {
    id: 'television', label: 'Television', innovation: 'TV_FOOTBALL', offerChance: 0.5, typicalAmount: 3650,
    headline: 'Local Television Agreement',
    blurb: 'A local station wants the rights to televise your games.',
    outlets: ['Television', 'TV 4', 'Channel 7'],
    league: {
      typicalPerTeam: 20.8, offerChance: 0.6,
      headline: 'League Television Rights',
      blurb: 'Television networks are bidding to broadcast league games nationally.',
      networks: ['National Television', 'Columbia Network', 'American Television', 'United Broadcasting'],
    },
  },
  {
    id: 'cable', label: 'Cable', innovation: 'CABLE_SPORTS', offerChance: 0.4, typicalAmount: 9120,
    headline: 'Regional Sports Network',
    blurb: 'A regional sports network is bidding for your local broadcast rights.',
    outlets: ['Sports Network', 'Cable Sports'],
    league: {
      typicalPerTeam: 55.6, offerChance: 0.5,
      headline: 'National Cable Package',
      blurb: 'Cable sports channels want a weekly package of league games.',
      networks: ['All-Sports Cable', 'National Sports Channel', 'Cable Sports Network'],
    },
  },
  {
    id: 'internet', label: 'Internet', innovation: 'INTERNET_BROADCASTING', offerChance: 0.4, typicalAmount: 1460,
    headline: 'Internet Broadcasting',
    blurb: 'A website wants to carry live audio and highlights of your games.',
    outlets: ['Online', 'Web Sports', 'Net Radio'],
    league: {
      typicalPerTeam: 20.8, offerChance: 0.5,
      headline: 'League Internet Rights',
      blurb: 'Internet companies want to carry league games and highlights online.',
      networks: ['WebCast Sports', 'NetSports', 'Online Sports Network'],
    },
  },
  {
    id: 'streaming', label: 'Streaming', innovation: 'STREAMING', offerChance: 0.4, typicalAmount: 7300,
    headline: 'Digital Streaming Rights',
    blurb: 'A streaming service wants to carry your local games.',
    outlets: ['Stream', 'Play', 'Live'],
    league: {
      typicalPerTeam: 69.4, offerChance: 0.5,
      headline: 'League Streaming Rights',
      blurb: 'Streaming services are competing for an exclusive window of league games.',
      networks: ['StreamMax', 'Prime Sports Stream', 'Live Sports Plus'],
    },
  },
]
