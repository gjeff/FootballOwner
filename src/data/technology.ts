import type { Anchor } from '../engine/util/interpolate'
import type { ElectronicMedium, MediaCategory } from '../types/technology'

// Technology & Infrastructure. Every number here is a tuning placeholder. The innovation
// effects themselves (fanTravel, travelCost, accessibility) live on the innovation
// definitions in data/events/innovations.json.

// ---- Transportation (T&I §4) ----

export const TRAVEL_COST = {
  /**
   * Index before any transport innovation in the catalog. Chosen so the innovations bring it
   * to 100 by 2000: railroads only partly built out by 1890 put an 1890 start near 330.
   */
  base: 346,
  /** Continuous gains start here, after the historical transport timeline (T&I §11.3). */
  continuousFrom: 2000,
  /** Share of the remaining gap to the floor closed each year. */
  continuousRate: 0.01,
  /** Efficiency never drops below this share of the innovation-driven index. */
  efficiencyFloor: 0.6,
  /** Index rise per point of event-driven inflation above normal (fuel shocks, wars). */
  shockSensitivity: 3,
}

/** Fan Travel Accessibility before any transport innovation in the catalog (T&I §4.8). */
export const FAN_TRAVEL_BASE = { metro: 0.78, market: 0.02, national: 0.0008 }
/** Practical limits (T&I §11.3): national attendance stays far less practical than local. */
export const FAN_TRAVEL_LIMITS = { metro: 1, market: 0.9, national: 0.1 }

// ---- Communications & Media (T&I §5) ----

/** Newspaper Accessibility era curve (T&I §5.5). The last anchor carries the curve on past 2026. */
export const NEWSPAPER_ACCESS: Anchor[] = [
  [1890, 0.6],
  [1920, 0.8],
  [1950, 0.9],
  [1960, 0.9],
  [1983, 0.85],
  [2000, 0.75],
  [2026, 0.45],
  [2060, 0.3],
]

/** Electronic accessibility grows faster in a strong economy and slower in a weak one (T&I §5.4). */
export const ACCESS_GROWTH = {
  normalGrowth: 0.02,
  sensitivity: 10,
  limits: [0.5, 1.5] as [number, number],
}

/** Which accessibility applies to each media agreement type (T&I §5.8). */
export const CATEGORY_MEDIUM: Record<MediaCategory, ElectronicMedium | 'newspaper'> = {
  newspaper: 'newspaper',
  radio: 'radio',
  television: 'television',
  cable: 'cable',
  internet: 'internet',
  streaming: 'internet',
}

/**
 * Preference for equivalent live coverage, best first (T&I §5.10). Newspapers carry no live
 * games, so they only ever count toward the indirect audience.
 */
export const LIVE_PREFERENCE: MediaCategory[] = [
  'streaming',
  'internet',
  'cable',
  'television',
  'radio',
]
