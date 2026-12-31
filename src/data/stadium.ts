import type { Anchor } from '@/engine/util/interpolate'

// Stadium & Facilities (Detail - Stadium and Facilities, Draft 1; claude/Stadium and Facilities
// Review.md). PROVISIONAL: every number here is a balancing parameter, not approved catalog data.
// Money is in year-2000 dollars unless it says otherwise; the economy's price level makes it nominal.

/**
 * Real construction cost per seat (year-2000 dollars) by year, interpolated (§6): rising real
 * complexity, independent of inflation. 1890 from the doc's illustrative $25,000 for 5,000 seats;
 * later points from typical builds of each era (1930s ballparks, 1960s multipurpose, 2000s, 2020s).
 */
export const CONSTRUCTION_PER_SEAT: Anchor[] = [[1890, 96], [1920, 100], [1933, 530], [1966, 2_650], [2000, 6_150], [2026, 15_000]]

/** Build cost multiplier by Facilities Quality: 0.6 + 0.8 × quality/100 (quality 50 = 1). */
export const qualityCostFactor = (quality: number) => 0.6 + 0.8 * (quality / 100)

/**
 * A year's rent as a share of the venue's construction cost. Early grounds were let at
 * commercial rates; later leases were subsidized by cities (1890 about the doc's $200 for 1,500 seats).
 */
export const RENT_SHARE: Anchor[] = [[1890, 0.03], [1950, 0.015], [2000, 0.005]]

/** A rented venue's upkeep the tenant pays, as a share of an owner's standard upkeep. */
export const RENTED_UPKEEP_SHARE = 0.4

/** Upkeep multipliers for significant technologies (§7: roofs cost more, turf less). */
export const UPKEEP_FACTORS = { enclosed: 1.3, retractable: 1.45, turf: 0.85 }

/** Poor condition costs more to keep running: up to this much extra upkeep at condition 0. */
export const CONDITION_UPKEEP = 0.5

/** Condition and quality, year by year (review decision 5). */
export const DRIFT = {
  /** A rented venue's condition stays inside this band whatever the tenant spends. */
  rentedBand: [35, 65] as [number, number],
  /** Facilities Quality lost each year as contemporary standards move on. */
  obsolescence: 1,
  /** Quality improves only with the venue in this good a condition... */
  improveAbove: 65,
  /** ...by this share of the spending trend (which is +6 at Lavish). */
  improveShare: 0.5,
}

/** Lights (§7, provisional): a small lift to crowds and to other (concession) revenue. */
export const LIGHTS = { attendance: 1.03, otherRevenue: 1.05 }

/**
 * What an owned stadium is worth (Jeff, Dec 30): `dayOne` of its cost when it opens, falling in a
 * straight line over `life` years to `final` of its cost (which keeps up with prices). A year uses
 * up less of its life when it is kept up well: 1 minus `perTrend` for each point of the yearly
 * condition trend (about -5 at Bare Minimum, +6 at Lavish).
 */
export const STADIUM_VALUE = { dayOne: 0.8, life: 50, final: 0.1, use: { perTrend: 1 / 12, least: 0.5, most: 1.5 } }

/** A renting franchise's operating value floor, in years of rent (review decision 4). */
export const RENTED_VALUE_FLOOR_YEARS = 5

// ---- Projects (§4) ----

/** Renovation levels: condition and quality afterwards, and cost as a share of rebuilding the venue, and the years added to its life. */
export const RENOVATIONS = {
  minor: { label: 'Minor renovation', condition: 80, qualityGain: 5, costShare: 0.1, years: 5 },
  major: { label: 'Major renovation', condition: 95, qualityGain: 15, costShare: 0.3, years: 15 },
  complete: { label: 'Complete modernization', condition: 100, qualityTo: 80, costShare: 0.6, years: 30 },
} as const

/** Technology changes during a renovation, as a share of rebuilding the venue. */
export const TECH_COST_SHARE = { lights: 0.03, turf: 0.02, grass: 0.02, enclosed: 0.4, retractable: 0.5 }

/** Expansion steps offered (share of current capacity), the premium per seat added, and the era's largest venue. */
export const EXPANSION = { steps: [0.1, 0.25, 0.5], premium: 1.2 }
export const MAX_CAPACITY: Anchor[] = [[1890, 10_000], [1920, 50_000], [1933, 80_000], [1966, 100_000], [2026, 100_000]]

/** New venues: build choices as multiples of today's demand, at this quality, plus a larger rental. */
export const NEW_VENUE = { buildSizes: [1, 1.3, 1.6], buildQuality: 70, rentalSize: 1.5, rentalQuality: 45 }

// ---- Initial stadiums (§5) ----

/**
 * A new franchise's three options, as multiples of its expected crowd: affordable local grounds,
 * a larger rental, and its own grounds. Building is usually unattractive for a new club.
 */
export const FOUNDING_OPTIONS = {
  local: { size: 1.1, quality: 40, condition: 50 },
  larger: { size: 1.8, quality: 45, condition: 55 },
  build: { size: 2.2, quality: 60, condition: 100 },
  minCapacity: 1_000,
}

/** Established stadiums at a takeover start: share owned (the rest leased), year-built range, turf share, lights. */
export const TAKEOVER_VENUES: Record<number, { owned: number; built: [number, number]; turf: number }> = {
  1933: { owned: 0.1, built: [1890, 1928], turf: 0 },
  1966: { owned: 0.2, built: [1915, 1965], turf: 0 },
  1983: { owned: 0.3, built: [1955, 1982], turf: 0.5 },
  2026: { owned: 0.6, built: [1995, 2024], turf: 0.4 },
}
/** At a takeover start, condition around this; quality comes from TAKEOVER_STADIUM. */
export const TAKEOVER_CONDITION = { mean: 65, sd: 12, min: 35, max: 95 }

// ---- Naming rights (review decision 7) ----

/** Annual naming-rights income per seat (2000 dollars) and the deal's length. */
export const NAMING_RIGHTS = { perSeat: 45, years: 10, minLevel: 5 }

/** Fictional companies for stadium names. No company names two stadiums at once. */
export const NAMING_COMPANIES: string[] = [
  'Acme Manufacturing', 'Continental Biscuit', 'Liberty Mills', 'Great Lakes Tire', 'Atlas Steel', 'Keystone Insurance',
  'Union Pacific Grain', 'Pioneer Savings', 'Northern Lumber', 'Summit Petroleum', 'Harbor Light Bank', 'Redwood Mutual',
  'Bluegrass Distilling', 'Prairie Mutual', 'Eagle Brewing', 'Majestic Motors', 'Coronet Radio', 'Silverline Rail',
  'Monarch Foods', 'Federal Tool', 'Granite State Paper', 'Sunbelt Energy', 'Ironwood Construction', 'Lakeshore Dairy',
  'Crown Tobacco', 'Midland Telephone', 'Patriot Airlines', 'Golden Valley Mills', 'Starlight Cinemas', 'Beacon Shipping',
  'Copperline Mining', 'Riverbend Credit Union', 'Horizon Wireless', 'Frontier Supermarkets', 'Cascade Software', 'Bayside Hotels',
  'Allied Chemical Works', 'Heartland Rail', 'Orion Electronics', 'Vanguard Auto Parts', 'Pinnacle Health', 'Tidewater Seafood',
  'Granite Peak Outdoors', 'Northstar Bank', 'Sterling Watch', 'Evergreen Pharmacy', 'Metro Transit', 'Blue Ridge Furniture',
  'Twin Rivers Casino', 'Dominion Power', 'Westward Freight', 'Capital Office Supply', 'Lone Star Cement', 'Sapphire Cruise Lines',
  'Thunderbird Gas', 'Quarry Hill Stone', 'Pacific Rim Trading', 'Ember Grills', 'Highland Spring Water', 'Mercury Courier',
]
