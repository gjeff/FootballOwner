// Tuning for the Overall Economy and Population simulations. Every number here is a
// placeholder, meant to be adjusted. World-specific values live in data/world/*.json.

/**
 * Normal (non-event) economy: each value moves toward its long-run mean. `persistence` is
 * the share of last year's gap to the mean that carries into this year; `volatility` is the
 * standard deviation of the yearly surprise. With Real Events, these means take an 1890 game
 * to roughly the 2000 reference (both indices near 100); without events, a little higher.
 */
export const NORMAL_ECONOMY = {
  inflation: { mean: 0.02, persistence: 0.6, volatility: 0.012 },
  growth: { mean: 0.02, persistence: 0.3, volatility: 0.015 },
  /** Base rate = real rate + the underlying inflation rate, smoothed. */
  realRate: 0.025,
  rateSmoothing: 0.6,
  rateVolatility: 0.004,
}

/** Hard limits on the values everything else sees, however events pile up. */
export const ECONOMY_LIMITS = {
  inflation: [-0.12, 0.25],
  growth: [-0.2, 0.12],
  baseRate: [0.005, 0.2],
} as const

/** Limits on the combined adjustment of overlapping events, before the limits above. */
export const EVENT_ADJUSTMENT_LIMITS = {
  inflation: [-0.1, 0.15],
  growth: [-0.15, 0.06],
  rate: [-0.03, 0.08],
} as const

export const FICTIONAL_EVENTS = {
  /** Keep the undisclosed schedule generated this many years ahead. */
  horizon: 30,
  /** No new event starts while this many are active. */
  maxConcurrent: 2,
}

/** Economic Condition thresholds, checked in this order. */
export const CONDITION_THRESHOLDS = {
  depressionGrowth: -0.06,
  /** Average growth over the last three years at or below this is also a depression. */
  depressionAverage: -0.03,
  recessionGrowth: -0.01,
  deflation: -0.01,
  highInflation: 0.06,
  boomGrowth: 0.04,
  slowdownGrowth: 0.0075,
}

export const POPULATION = {
  /**
   * From this year every area uses the common baseline (Demographics §5.4). County growth follows
   * each county's own census trend through 2020, the last census year (Jeff, Dec 19).
   */
  commonBaselineFrom: 2021,
  commonBaselineGrowth: 0.005,
  momentumPersistence: 0.6,
  momentumVolatility: 0.005,
  growthLimits: [-0.03, 0.08] as const,
}

/** County-based markets (Jeff, Dec 19). */
export const MARKET_AREA = {
  /** A city's market: every county whose border is within this many miles. The data goes to 50. */
  radiusMiles: 50,
}

export const REGIONAL_ECONOMY = {
  /** Share of the gap to 100 closed each year. Small: regions stay rich or poor for a long time. */
  reversion: 0.01,
  volatility: 0.6,
  limits: [50, 200] as const,
}
