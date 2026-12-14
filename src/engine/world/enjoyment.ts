import { ENJOYMENT, ENJOYMENT_EXPECTATIONS } from '@/data/popularity'
import type { GameResult } from '../sim/types'

// Game Enjoyment (Popularity §7), one game at a time, from what the engine reports
// (Simulation Engine: enjoyment inputs, lead changes and win-probability drama). PROVISIONAL
// first pass on the ENJOYMENT references (modern football). Scoring counts only at the extremes
// (§7.3). Fans judge it against what they are used to (judgedEnjoyment), so the raw value can sit
// far from 0 in an era whose football looks nothing like today's.

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** One game's raw enjoyment against the modern references: about -1..1 today, unbounded otherwise (within ±3). */
export function gameEnjoyment(r: Pick<GameResult, 'score' | 'enjoyment' | 'plays'>): number {
  const E = ENJOYMENT
  const e = r.enjoyment
  const margin = Math.abs(r.score[0] - r.score[1])
  const plays = Math.max(1, r.plays.length)
  let v = 0
  v += E.closeGames.weight * ((margin <= E.closeMargin ? 1 : 0) - E.closeGames.neutral)
  v += E.leadChanges.weight * (e.drama.leadChanges - E.leadChanges.neutral)
  v += E.comebacks.weight * ((e.drama.comeback >= E.comebackPoints ? 1 : 0) - E.comebacks.neutral)
  v += E.explosiveShare.weight * (e.explosivePlays / plays - E.explosiveShare.neutral)
  const [lo, hi] = E.scoringBand
  for (const pts of r.score) v -= E.scoringPenalty * (Math.max(0, lo - pts) + Math.max(0, pts - hi))
  v -= E.durationPenalty * Math.max(0, e.elapsedSeconds / 60 - E.durationLimit)
  v -= E.penaltiesPenalty * Math.max(0, e.calledPenalties - E.penaltiesLimit)
  v -= E.controversy * e.badCalls
  v -= E.injuries.weight * (e.seriousInjuries - E.injuries.neutral)
  return clamp(v, -3, 3)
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
