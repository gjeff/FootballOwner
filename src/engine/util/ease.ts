/**
 * Ease a 1-100 rating toward 100 instead of cutting it off there: unchanged up to `from`, then ever
 * closer to 100 without reaching it. Two ratings that would both have been cut to 100 keep their
 * order and some of their distance.
 */
export const easeTop = (v: number, from: number): number => (v <= from ? v : 100 - (100 - from) * Math.exp(-(v - from) / (100 - from)))
