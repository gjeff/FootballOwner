import { ENJOYMENT, ENJOYMENT_EXPECTATIONS } from '@/data/popularity'
import { ENJOYMENT_PARTS, type EnjoymentPart, type EnjoymentReasons } from '@/types/world'
import type { GameResult } from '../sim/types'

// Game Enjoyment (Popularity §7), one game at a time, from what the engine reports
// (Simulation Engine: enjoyment inputs, lead changes and win-probability drama). PROVISIONAL
// first pass on the ENJOYMENT references (modern football). Scoring counts only at the extremes
// (§7.3). Fans judge it against what they are used to (judgedEnjoyment), so the raw value can sit
// far from 0 in an era whose football looks nothing like today's.

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

type Watched = Pick<GameResult, 'score' | 'enjoyment' | 'plays'>

/** One game's raw enjoyment, reason by reason, against the modern references. They add up to gameEnjoyment before its limits. */
export function enjoymentParts(r: Watched): Record<EnjoymentPart, number> {
  const E = ENJOYMENT
  const e = r.enjoyment
  const [lo, hi] = E.scoringBand
  return {
    close: E.closeGames.weight * ((Math.abs(r.score[0] - r.score[1]) <= E.closeMargin ? 1 : 0) - E.closeGames.neutral),
    drama: E.leadChanges.weight * (e.drama.leadChanges - E.leadChanges.neutral) + E.comebacks.weight * ((e.drama.comeback >= E.comebackPoints ? 1 : 0) - E.comebacks.neutral),
    bigPlays: E.explosiveShare.weight * (e.explosivePlays / Math.max(1, r.plays.length) - E.explosiveShare.neutral),
    lowScoring: -E.scoringPenalty * r.score.reduce((t, pts) => t + Math.max(0, lo - pts), 0),
    highScoring: -E.scoringPenalty * r.score.reduce((t, pts) => t + Math.max(0, pts - hi), 0),
    length: -E.durationPenalty * Math.max(0, e.elapsedSeconds / 60 - E.durationLimit),
    penalties: -E.penaltiesPenalty * Math.max(0, e.calledPenalties - E.penaltiesLimit),
    badCalls: -E.controversy * e.badCalls,
    injuries: -E.injuries.weight * (e.seriousInjuries - E.injuries.neutral),
  }
}

/** One game's raw enjoyment against the modern references: about -1..1 today, unbounded otherwise (within ±3). */
export const gameEnjoyment = (r: Watched): number => clamp(Object.values(enjoymentParts(r)).reduce((a, b) => a + b, 0), -3, 3)

/** A Game Week's enjoyment reason by reason, each game counted by its crowd. */
export function weekParts(games: { result: Watched; attendance: number }[]): Record<EnjoymentPart, number> {
  const out = emptyParts()
  const all = games.reduce((t, g) => t + Math.max(1, g.attendance), 0)
  for (const g of games) {
    const p = enjoymentParts(g.result)
    for (const k of ENJOYMENT_PARTS) out[k] += (p[k] * Math.max(1, g.attendance)) / all
  }
  return out
}

const emptyParts = () => Object.fromEntries(ENJOYMENT_PARTS.map((k) => [k, 0])) as Record<EnjoymentPart, number>

/**
 * Keeps why a season's football was liked or not (Jeff, Dec 31), for the popularity lists: how each
 * week was judged, and each reason against what fans are used to of it, which moves as the whole does.
 */
export function rememberEnjoyment(prior: EnjoymentReasons | undefined, year: number, enjoyment: number, parts: Record<EnjoymentPart, number>, weeksPerSeason: number): EnjoymentReasons {
  const E = ENJOYMENT_EXPECTATIONS
  const settled = (prior?.weeks ?? 0) >= weeksPerSeason
  const weeks = (prior?.weeks ?? 0) + 1
  const step = settled ? 1 - (1 - E.yearlyAdaptation) ** (1 / Math.max(1, weeksPerSeason)) : 1 / weeks
  const same = prior?.season.year === year ? prior.season : { year, weeks: 0, enjoyment: 0, parts: emptyParts() }
  const expected = emptyParts()
  const now = emptyParts()
  for (const k of ENJOYMENT_PARTS) {
    const before = prior?.expected[k] ?? parts[k]
    expected[k] = before + step * (parts[k] - before)
    now[k] = same.parts[k] + parts[k] - E.adapted * (settled ? before : expected[k])
  }
  return { expected, weeks, season: { year, weeks: same.weeks + 1, enjoyment: same.enjoyment + enjoyment, parts: now } }
}

/** A Game Week's raw enjoyment: its games, each counted by how many people were there to see it. */
export function weekEnjoyment(games: { result: Pick<GameResult, 'score' | 'enjoyment' | 'plays'>; attendance: number }[]): number {
  let total = 0
  let weight = 0
  for (const g of games) {
    const w = Math.max(1, g.attendance)
    total += gameEnjoyment(g.result) * w
    weight += w
  }
  return weight > 0 ? total / weight : 0
}

export interface EnjoymentExpectation {
  /** What fans are used to, on the raw scale. */
  expected: number
  /** Game Weeks judged so far; the first season sets the expectation outright. */
  weeks: number
}

/**
 * How a week's football is judged (Popularity §7.7; Simulation Engine integration: expectations
 * adapt gradually but not completely). Fans weigh it against what they are used to, which moves
 * toward what they see. Over the first season the expectation is simply the average so far: the
 * football of the day is what the first fans know.
 */
export function judgeEnjoyment(raw: number, prior: EnjoymentExpectation | undefined, weeksPerSeason: number): { enjoyment: number; expectation: EnjoymentExpectation } {
  const E = ENJOYMENT_EXPECTATIONS
  const weeks = (prior?.weeks ?? 0) + 1
  const settled = (prior?.weeks ?? 0) >= weeksPerSeason
  const before = prior?.expected ?? raw
  const expected = settled ? before + (1 - (1 - E.yearlyAdaptation) ** (1 / Math.max(1, weeksPerSeason))) * (raw - before) : before + (raw - before) / weeks
  const reference = settled ? before : expected
  return { enjoyment: clamp(raw - E.adapted * reference, -1, 1), expectation: { expected, weeks } }
}
