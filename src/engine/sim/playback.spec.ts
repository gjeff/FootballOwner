import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import { buildOptions } from '../league/difficulty'
import { createFoundedGame } from '../testSupport'
import { buildGameInput } from './adapter'
import { simulateGame } from './game'
import { completedDrives, frameAt, gameMs, revealedHighlights, revealedPeriodScores, revealedScore, revealedStats } from './playback'

const s = createFoundedGame(
  { startYear: 1890, cityId: 'canton-oh', teamLocationName: 'Canton', leagueName: 'The League', teamCount: 6, options: buildOptions('normal', getEra(1890)) },
  11,
)
const [A, B] = s.franchises.map((f) => f.id) as [string, string]
const result = simulateGame(buildGameInput(s, { homeId: A, awayId: B, seed: 99 }))

describe('game playback', () => {
  it('starts empty and ends exactly at the stored result at every speed', () => {
    for (const speed of [1, 2, 4]) {
      const start = frameAt(result, 0, speed)
      expect(revealedScore(result, start)).toEqual([0, 0])
      expect(completedDrives(result, start)).toHaveLength(0)
      const end = frameAt(result, gameMs(speed) + 1, speed)
      expect(end.done).toBe(true)
      expect(revealedScore(result, end)).toEqual(result.score)
      expect(revealedPeriodScores(result, end)).toEqual(result.periodScores)
      expect(revealedStats(result, end)).toBe(result.playerStats)
      expect(revealedHighlights(result, end)).toHaveLength(result.plays.filter((p) => p.highlight).length)
    }
  })

  it('takes about 30 seconds at 1x and 7-8 at 4x (Engine §15)', () => {
    // Slow runs at half speed (Jeff, Dec 28).
    expect(gameMs(0.5)).toBe(60_000)
    expect(frameAt(result, 29_000, 1).done).toBe(false)
    expect(frameAt(result, 30_001, 1).done).toBe(true)
    expect(gameMs(4) / 1000).toBeGreaterThanOrEqual(7)
    expect(gameMs(4) / 1000).toBeLessThanOrEqual(8)
  })

  it('skip reveals everything', () => {
    const f = frameAt(result, 0, 0)
    expect(f.done).toBe(true)
    expect(revealedScore(result, f)).toEqual(result.score)
  })

  it('never goes backwards, and the running totals match the stored ones once all drives are revealed', () => {
    let prev = -1
    let prevPoints = 0
    for (let ms = 0; ms <= gameMs(1); ms += 250) {
      const f = frameAt(result, ms, 1)
      expect(f.playIndex).toBeGreaterThanOrEqual(prev)
      const pts = revealedScore(result, f)[0] + revealedScore(result, f)[1]
      expect(pts).toBeGreaterThanOrEqual(prevPoints)
      prev = f.playIndex
      prevPoints = pts
    }
    // Once every drive is revealed, the summed drive deltas (the in-progress view) equal the engine's final lines.
    const lastDriveFrame = { driveIndex: result.drives.length - 1, progress: 1, playIndex: result.plays.length - 1, done: false }
    const shown = revealedStats(result, lastDriveFrame)
    for (const [id, line] of Object.entries(result.playerStats))
      for (const k of ['rushAtt', 'rushYds', 'tackles', 'fga', 'fgm'] as const) expect(shown[id]?.[k] ?? 0, `${id} ${k}`).toBe(line[k] ?? 0)
  })
})
