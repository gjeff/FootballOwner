import { describe, expect, it } from 'vitest'
import { economyDemand, gameCrowd, importanceDemand } from '../finance/estimators'
import { IMPORTANCE } from '@/data/season'
import { gameEnjoyment, judgeEnjoyment, weekEnjoyment } from './enjoyment'
import type { GameResult } from '../sim/types'

type Game = Pick<GameResult, 'score' | 'enjoyment' | 'plays'>

const game = (score: [number, number], drama: Partial<GameResult['enjoyment']['drama']> = {}, extra: Partial<GameResult['enjoyment']> = {}): Game => ({
  score,
  plays: new Array(140).fill(null) as GameResult['plays'],
  enjoyment: {
    scoringPlays: 6, scoringOpportunities: 8, variety: 0.5, explosivePlays: 4, elapsedSeconds: 180 * 60, liveSeconds: 11 * 60, interruptionSeconds: 0,
    calledPenalties: 6, badCalls: 0, physicality: 0, injuries: 2, seriousInjuries: 0.7, catastrophic: 0,
    drama: { leadChanges: 0.45, lateLeadChanges: 0, uncertainty: 1, comeback: 0, winnerPregameWp: 0.5, decisiveMoments: 0, ...drama },
    ...extra,
  },
})

describe('Game Enjoyment (Popularity §7)', () => {
  it('prefers a close game with lead changes to a blowout', () => {
    const close = gameEnjoyment(game([21, 17], { leadChanges: 3, comeback: 10 }))
    const blowout = gameEnjoyment(game([45, 0]))
    expect(close).toBeGreaterThan(0)
    expect(blowout).toBeLessThan(0)
  })

  it('stays within ±3 and loses some to bad calls and serious injuries', () => {
    const ugly = gameEnjoyment(game([3, 0], {}, { badCalls: 20, seriousInjuries: 6, calledPenalties: 30 }))
    expect(ugly).toBe(-3)
    expect(gameEnjoyment(game([20, 17], {}, { badCalls: 2 }))).toBeLessThan(gameEnjoyment(game([20, 17])))
  })

  it('judges a week against what fans are used to, set by the first season', () => {
    let exp: ReturnType<typeof judgeEnjoyment>['expectation'] | undefined
    // An 1890-style season: low-scoring football that looks poor by today's references.
    const firsts: number[] = []
    for (let w = 0; w < 6; w++) {
      const j = judgeEnjoyment(-1.8, exp, 6)
      firsts.push(j.enjoyment)
      exp = j.expectation
    }
    // The football of the day is what fans know: barely held against it.
    for (const e of firsts) expect(Math.abs(e)).toBeLessThan(0.25)
    // Better football than they're used to is enjoyed; the expectation moves toward it gradually.
    const better = judgeEnjoyment(-0.8, exp, 6)
    expect(better.enjoyment).toBeGreaterThan(0.5)
    expect(better.expectation.expected).toBeGreaterThan(-1.8)
    expect(better.expectation.expected).toBeLessThan(-1.7)
  })

  it('weights the week by attendance', () => {
    const big = { result: game([24, 21], { leadChanges: 3 }), attendance: 50_000 }
    const small = { result: game([42, 0]), attendance: 1_000 }
    expect(weekEnjoyment([big, small])).toBeGreaterThan(weekEnjoyment([{ ...big, attendance: 1_000 }, { ...small, attendance: 50_000 }]))
  })
})

describe('Attendance demand', () => {
  it('rises with game importance: preseason, regular season, postseason', () => {
    const pre = importanceDemand(IMPORTANCE.preseason)
    const early = importanceDemand(IMPORTANCE.regularStart)
    const late = importanceDemand(IMPORTANCE.regularEnd)
    const post = importanceDemand(IMPORTANCE.postseason)
    expect(pre).toBeLessThan(early)
    expect(early).toBeLessThan(late)
    expect(late).toBeLessThan(post)
    // The regular season averages about an ordinary game, so the yearly projections hold.
    expect((early + late) / 2).toBeCloseTo(1, 1)
  })

  it('keeps the preseason small even where demand far exceeds the seats, and sells out the playoffs', () => {
    const cap = 50_000
    expect(gameCrowd(200_000, cap, IMPORTANCE.preseason)).toBeLessThan(cap * 0.5)
    expect(gameCrowd(200_000, cap, IMPORTANCE.postseason, 0.7)).toBe(cap) // bad weather, still sold out
    expect(gameCrowd(40_000, cap, IMPORTANCE.postseason)).toBe(cap)
    expect(gameCrowd(30_000, cap, IMPORTANCE.regularEnd, 0.7)).toBeLessThan(30_000)
  })

  it('falls in a depression and rises a little in a boom', () => {
    const at = (growth: number) => economyDemand({ economy: { actual: { growth } } } as never)
    expect(at(-0.13)).toBeLessThan(at(0.02))
    expect(at(0.02)).toBeCloseTo(1)
    expect(at(0.06)).toBeGreaterThan(1)
    expect(at(-0.5)).toBeGreaterThanOrEqual(0.75)
  })
})
