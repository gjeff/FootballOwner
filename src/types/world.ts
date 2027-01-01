// The world the league lives in: the Overall Economy, World Events, and Population, Regional
// Economy & Demographics. See "Detail - Overall Economy" and "Detailed - Demographics".
// Fractions throughout (0.02 = 2%). Indices are 100 in the reference year 2000.

/** Climate of a city (Gameplay Baselines §10). Lives here because it's world data. */
export const CLIMATE_TYPES = [
  'northernContinental',
  'temperateContinental',
  'mountain',
  'pacificNorthwest',
  'mediterranean',
  'hotHumid',
  'hotDry',
  'southernTemperate',
  'semiAridContinental'
] as const
export type ClimateType = (typeof CLIMATE_TYPES)[number]

// ---- Data files (src/data/world/*.json). Never saved: a game copies what it needs. ----

/** Demographic values shared by every geographic level. Inclusive of subordinate areas. */
export interface GeoDemographicsData {
  population: number
  /** Expected annual growth until 2025, when every area switches to the common rate. */
  baselineGrowth: number
  /** 100 = national average per-capita purchasing power. */
  economicStrength: number
  sportsFanPct: number
  footballFanPct: number
  leagueFanPct: number
}

export interface NationData extends GeoDemographicsData { id: string; name: string }
export interface MarketData extends GeoDemographicsData { id: string; name: string; nationId: string }
/** A city is a metropolitan area. Name and location live in data/cities.ts. */
export interface CityData extends GeoDemographicsData {
  id: string
  marketId: string
  /** General climate (Gameplay Baselines §10.2). Defaults to temperate continental. */
  climateType?: ClimateType
}

export interface FanDemographics {
  casualFanPct: number
  dieHardFanPct: number
}

export interface FranchiseDemographics {
  metro: FanDemographics
  market: FanDemographics
  national: FanDemographics
}

/** One file per supported starting year. */
export interface WorldData {
  schemaVersion: number
  dataVersion: string
  startYear: number
  notes?: string
  economy: {
    priceIndex: number; growthIndex: number; inflation: number; growth: number; baseRate: number
    /** National Average Annual Earnings in that year's dollars (Talent Pool §5). */
    nationalEarnings: number
  }
  nations: NationData[]
  markets: MarketData[]
  cities: CityData[]
  /** Fan percentages every founding franchise starts with. */
  franchiseFans: FranchiseDemographics
}

/** Added to the normal economy while an event is active. */
export interface EconomicAdjustment {
  growth: number
  inflation: number
  rate: number
}

export type EventShape = 'front' | 'hump' | 'flat'

/**
 * A Sports & Cultural effect (Popularity §6). `sports` moves General Sports Interest;
 * `footballShare` moves football's share of the sports audience. Fractions of population.
 */
export interface InterestAdjustment {
  sports: number
  footballShare: number
}

export interface WorldEventTypeData {
  id: string
  label: string
  shape: EventShape
  /** At severity 1, at the event's peak year. */
  impact: EconomicAdjustment
  /**
   * Major events (wars, depressions) are what the No Major Events setting turns off. Sports
   * and cultural shifts are not major and always happen. Defaults to true.
   */
  major?: boolean
  /** The start is shown as a dialog, not only Breaking News. Defaults to false. */
  popup?: boolean
  /** Added to each year's change in interest while active, at severity 1 and the peak. */
  interest?: InterestAdjustment
  /** Lasting shift in the long-run tendencies, at severity 1, phased in over the event. */
  persistent?: InterestAdjustment
  fictional: { annualChance: number; duration: [number, number]; severity: [number, number] }
  /** {year} and {decade} are filled in. */
  names: string[]
  description: string
}

export interface HistoricalEventData {
  id: string
  type: string
  name: string
  startYear: number
  duration: number
  severity: number
  description: string
  /** Optional explicit impact per year; otherwise built from the type's shape. */
  profile?: EconomicAdjustment[]
  /** Overrides the type's popup. */
  popup?: boolean
  /** The Events and Innovations Catalog's World Event ID, where there is one. */
  catalogId?: string
}

export interface WorldEventsData {
  schemaVersion: number
  dataVersion: string
  notes?: string
  types: WorldEventTypeData[]
  historical: {
    /** Real Events after this year are generated, as with Made-Up Events. */
    timelineEnd: number
    events: HistoricalEventData[]
  }
}

// ---- Saved state ----

/** Historical and fictional events alike, once scheduled. Processing never looks at `source`. */
export interface WorldEvent {
  id: string
  type: string
  name: string
  description: string
  source: 'historical' | 'fictional'
  startYear: number
  /** One entry per year, starting at startYear. Its length is the duration. */
  profile: EconomicAdjustment[]
  /** Yearly interest effects, same length as profile. Absent for purely economic events. */
  interest?: InterestAdjustment[]
  /** Lasting shift once fully phased in (already scaled by severity). */
  persistent?: InterestAdjustment
  /** Its start is shown as a dialog. */
  popup?: boolean
}

export interface EconomicValues {
  inflation: number
  growth: number
  baseRate: number
}

export type EconomicCondition =
  | 'Normal Growth'
  | 'Economic Boom'
  | 'Economic Slowdown'
  | 'Recession'
  | 'Depression'
  | 'High Inflation'
  | 'Deflation'

export interface EconomyRecord {
  year: number
  underlying: EconomicValues
  actual: EconomicValues
  priceIndex: number
  growthIndex: number
  nationalEarnings: number
  condition: EconomicCondition
  /** Ids of events active this year. */
  events: string[]
}

export interface EconomyState {
  /** League year the current values belong to. */
  year: number
  /** Before World Events. Next year's normal fluctuation starts from these. */
  underlying: EconomicValues
  /** After World Events. What everything else uses. */
  actual: EconomicValues
  /** Cumulative price level, 2000 = 100. */
  priceIndex: number
  /** Cumulative real per-capita growth, 2000 = 100. */
  growthIndex: number
  /** National Average Annual Earnings, nominal (Talent Pool §5). */
  nationalEarnings: number
  condition: EconomicCondition
  history: EconomyRecord[]
}

/**
 * One non-overlapping population (Jeff, Dec 19: county-based markets): a county, or the rest of
 * a nation outside every listed county. Under Standardized City Populations each league city
 * gets a made-up metro and market group of its own instead. Totals are always sums of groups.
 */
export interface GeoGroup {
  population: number
  baselineGrowth: number
  /** This year's actual growth. */
  growth: number
  /** Persistent part of growth above or below the baseline, carried year to year. */
  momentum: number
  economicStrength: number
  sportsFanPct: number
  footballFanPct: number
  leagueFanPct: number
  /**
   * The area's starting interest against the nation's, as ratios: sports interest, and
   * football's share of sports fans. Its interest keeps pulling toward that gap (Popularity §19).
   */
  sportsBias: number
  footballBias: number
}

export interface CountyGeo { name: string; nationId: string; group: GeoGroup }
export interface NationGeo { name: string; rest: GeoGroup }

/**
 * A city's reach, as group keys: its home county is the metro; every other county whose border
 * is within the market radius is its market. Markets of nearby cities overlap; the people in a
 * shared county are counted once, and the franchises around them compete for them.
 */
export interface CityGeo {
  metro: string
  market: string[]
  nationId: string
  climateType?: ClimateType
}

/** Level populations a franchise's percentages applied to that year. */
export type LevelPopulations = Record<keyof FranchiseDemographics, number>

export interface FranchiseFanRecord {
  franchiseId: string
  cityId: string
  pops: LevelPopulations
  fans: FranchiseDemographics
}

/** Whole-nation counts of people and fans in a year. */
export interface AudienceTotals {
  population: number
  sports: number
  football: number
  league: number
}

/**
 * One League Year's demographics, kept small (Jeff, Dec 19): each nation's totals and each
 * franchise's fans with the populations they applied to. Past county populations aren't kept.
 */
export interface DemographicsRecord {
  year: number
  nations: Record<string, AudienceTotals>
  franchises: FranchiseFanRecord[]
}

/** What makes a game enjoyable or not to fans (Popularity §7). */
export const ENJOYMENT_PARTS = ['close', 'drama', 'bigPlays', 'lowScoring', 'highScoring', 'length', 'penalties', 'badCalls', 'injuries'] as const
export type EnjoymentPart = (typeof ENJOYMENT_PARTS)[number]

/** Why the football was liked or not (Jeff, Dec 31): what fans are used to of each part, and the latest season's weeks added up. */
export interface EnjoymentReasons {
  expected: Record<EnjoymentPart, number>
  weeks: number
  season: { year: number; weeks: number; enjoyment: number; parts: Record<EnjoymentPart, number> }
}

export interface WorldState {
  /** League year the populations belong to. */
  year: number
  /** Population groups by key: county FIPS codes, or `std:<cityId>` / `std:<cityId>:market`. */
  counties: Record<string, CountyGeo>
  cities: Record<string, CityGeo>
  nations: Record<string, NationGeo>
  history: DemographicsRecord[]
  /** Standardized City Populations (New Game option, Jeff, Dec 14): kept even every year. */
  standard?: boolean
  /** Every area's population in each of the last ten years, in groupEntries order, for the growth shown on the Relocation map (Jeff, Dec 31). */
  past?: { year: number; pops: number[] }[]
  /** College football has been counted in local interest (Jeff, Dec 31); absent in older saves until they are loaded. */
  college?: boolean
  /** What fans are used to in a game (Popularity §7.7); set by the first season's Game Weeks. */
  enjoyment?: { expected: number; weeks: number }
  /** Absent in older saves until their next Game Week. */
  enjoymentWhy?: EnjoymentReasons
}

/** The World Events schedule: decided ahead of time and saved, so a game replays the same way. */
export interface WorldEventsState {
  schedule: WorldEvent[]
  /** Last year the fictional schedule is planned through; null when no fictional events. */
  scheduledThrough: number | null
  /** False under the None events option: no wars or depressions. */
  majorEvents: boolean
}
