import type { DriveRecord, GameResult, HighlightTag, PlayRecord, StatKey, StatLine } from './types'

// Game presentation timeline (Football Simulation Engine §15). The game is already simulated and
// committed; playback only reveals it. Drives play in order, each taking time in proportion to its
// plays, so a whole game lasts about 30 seconds at 1x (about 7-8 at 4x). Skip reveals everything.
// Nothing here can change an outcome: every number shown comes from the stored result.

export const SECONDS_AT_1X = 30

export interface Frame {
  /** Drive being revealed (or the last one when done). */
  driveIndex: number
  /** 0-1 through that drive. */
  progress: number
  /** Last play revealed so far (-1 before the first). */
  playIndex: number
  done: boolean
}

/** Each drive's share of the game's running time (at least one play's worth). */
export function driveWeights(result: GameResult): number[] {
  return result.drives.map((d) => Math.max(1, d.plays))
}

/** Where the reveal stands after `elapsedMs` at the given speed (0 = skipped to the end). */
export function frameAt(result: GameResult, elapsedMs: number, speed: number): Frame {
  const drives = result.drives
  const last = Math.max(0, drives.length - 1)
  if (!drives.length || speed <= 0) return { driveIndex: last, progress: 1, playIndex: result.plays.length - 1, done: true }
  const weights = driveWeights(result)
  const total = weights.reduce((t, w) => t + w, 0)
  let t = ((elapsedMs / 1000) * speed * total) / SECONDS_AT_1X
  for (let i = 0; i < drives.length; i++) {
    const w = weights[i]!
    if (t < w) {
      const progress = t / w
      const d = drives[i]!
      const span = Math.max(0, d.lastPlay - d.firstPlay + 1)
      return { driveIndex: i, progress, playIndex: Math.min(d.lastPlay, d.firstPlay - 1 + Math.floor(progress * span)), done: false }
    }
    t -= w
  }
  return { driveIndex: last, progress: 1, playIndex: result.plays.length - 1, done: true }
}

/** Milliseconds a full game takes at a speed. */
export const gameMs = (speed: number) => (speed > 0 ? (SECONDS_AT_1X * 1000) / speed : 0)

export function revealedPlay(result: GameResult, f: Frame): PlayRecord | null {
  return f.playIndex >= 0 ? (result.plays[f.playIndex] ?? null) : null
}

/** Score after the last revealed play; the final score once done. */
export function revealedScore(result: GameResult, f: Frame): [number, number] {
  if (f.done) return result.score
  return revealedPlay(result, f)?.scoreAfter ?? [0, 0]
}

/** Points by period for the revealed plays. */
export function revealedPeriodScores(result: GameResult, f: Frame): [number[], number[]] {
  if (f.done) return result.periodScores
  // Every period of the game gets a column (overtime included); later periods stay at 0 until reached.
  const periods = result.periodScores[0].length
  const out: [number[], number[]] = [Array<number>(periods).fill(0), Array<number>(periods).fill(0)]
  for (let i = 0; i <= f.playIndex && i < result.plays.length; i++) {
    const p = result.plays[i]!
    if (p.score) out[p.score.team][Math.min(p.period, periods) - 1]! += p.score.points
  }
  return out
}

/** Drives whose reveal is complete. */
export function completedDrives(result: GameResult, f: Frame): DriveRecord[] {
  return result.drives.slice(0, f.done || f.progress >= 1 ? f.driveIndex + 1 : f.driveIndex)
}

/** Player lines so far: summed drive deltas while playing, the stored totals once done. */
export function revealedStats(result: GameResult, f: Frame): Record<string, StatLine> {
  if (f.done) return result.playerStats
  const out: Record<string, StatLine> = {}
  for (const d of completedDrives(result, f)) {
    for (const [id, line] of Object.entries(d.statDeltas)) {
      const acc = (out[id] ??= {})
      for (const [k, v] of Object.entries(line) as [StatKey, number][]) acc[k] = k.endsWith('Long') ? Math.max(acc[k] ?? -Infinity, v) : (acc[k] ?? 0) + v
    }
  }
  return out
}

export function revealedHighlights(result: GameResult, f: Frame): { play: PlayRecord; tag: HighlightTag }[] {
  const limit = f.done ? result.plays.length - 1 : f.playIndex
  return result.plays.filter((p) => p.highlight && p.index <= limit).map((p) => ({ play: p, tag: p.highlight! }))
}

/** Short drive-result labels for the chart. */
export const DRIVE_LABEL: Record<DriveRecord['result'], string> = {
  touchdown: 'TD', fieldGoal: 'FG', missedFieldGoal: 'MISS', punt: 'PUNT', downs: 'DOWNS', fumble: 'FUM', interception: 'INT', safety: 'SAF',
  endOfHalf: 'HALF', endOfGame: 'END', puntRecovered: 'REC',
}

/** Period label for the active rules (halves, thirds or quarters; overtime after regulation). */
export function periodLabel(periods: number, period: number): string {
  if (period > periods) return `OT${period - periods > 1 ? period - periods : ''}`
  if (periods === 2) return `H${period}`
  if (periods === 3) return `P${period}`
  return `Q${period}`
}

export const clockText = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
