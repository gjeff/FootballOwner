import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import { REAL_LIFE, REVIEW } from '@/data/news'
import { REAL_LIFE_STORIES } from '@/data/realLife'
import type { NewsItem } from '@/types/events'
import type { GameState } from '@/types/game'
import { addDays } from '../calendar/dates'
import { buildOptions } from '../league/difficulty'
import { createNewGame } from '../league/newGame'
import { advance } from '../phases/advance'
import { answerMediaOffers, resolveDecisions, supportFinances } from '../testSupport'
import { rankedGames } from './headlines'
import { pickRealLife, readNews, startTickerClock, tellRealLife, tickerStories } from './realLife'

// The review screen and the real-life ticker (Jeff, Dec 15).

const start = (year: number, teams: number, city: string): GameState =>
  createNewGame({ startYear: year, cityId: city, teamLocationName: 'Home', leagueName: 'The League', teamCount: teams, options: buildOptions('normal', getEra(year)) }, 3)

const step = (s: GameState) => {
  const ready = supportFinances(answerMediaOffers(resolveDecisions(s)))
  return { before: ready, after: advance(ready, ready.clock.gameWeek !== null ? { kind: 'playWeek' } : { kind: 'endOfPhase' }).state }
}
function play(s: GameState, years: number, each: (before: GameState, after: GameState) => void): GameState {
  const until = s.clock.leagueYear + years
  while (s.clock.leagueYear < until && !s.gameOver) {
    const r = step(s)
    each(r.before, r.after)
    s = r.after
  }
  return s
}
const realLife = (s: GameState) => s.events.news.filter((n) => n.kind === 'REAL_LIFE')

describe('the week in review', () => {
  it('leads with the owner’s game, reports the league, and never repeats a news story', () => {
    const reported: string[] = []
    let weeks = 0
    play(start(1920, 14, 'canton-oh'), 1, (before, after) => {
      const r = after.review
      if (!r || r.key === before.review?.key) return
      reported.push(...r.desk, ...(r.light ? [r.light] : []), ...r.headlines.flatMap((h) => h.newsId ?? []))
      // Outside news is only on the ticker.
      for (const id of r.desk) expect(after.events.news.find((n) => n.id === id)?.ticker).toBeUndefined()
      expect(r.around.every((g) => g.items.length > 0 && g.items.length <= REVIEW.groupItems + 1)).toBe(true)
      if (r.kind !== 'week') return
      weeks++
      const games = rankedGames(after)
      expect(games).toHaveLength(7)
      const own = games[0]!.g
      expect([own.homeId, own.awayId]).toContain(after.userFranchiseId)
      expect(r.headlines[0]!.gameId).toBe(own.id)
      const ofGames = r.headlines.filter((h) => h.gameId)
      expect(ofGames.length).toBe(1 + REVIEW.weekHeadlines)
      // One story a game, and at most one more from the league, such as its Player of the Month.
      expect(new Set(ofGames.map((h) => h.gameId)).size).toBe(ofGames.length)
      expect(r.headlines.length - ofGames.length).toBeLessThanOrEqual(1)
    })
    expect(weeks).toBe(10)
    expect(new Set(reported).size).toBe(reported.length)
  }, 300_000)

  it('changes nothing about the game itself', () => {
    const a = play(start(1890, 6, 'canton-oh'), 1, () => {})
    // Without a review or ticker history, the same seed plays the same year.
    let b = start(1890, 6, 'canton-oh')
    while (b.clock.leagueYear < 1891) b = { ...step({ ...b, review: undefined }).after }
    expect(b.results).toEqual(a.results)
    expect(b.rngState).toEqual(a.rngState)
  }, 300_000)
})

describe('the real-life ticker', () => {
  it('adds at most one story each time the game advances, never early, never twice', () => {
    const told: string[] = []
    play(start(1920, 14, 'canton-oh'), 2, (before, after) => {
      const had = new Set(realLife(before).map((n) => n.id))
      const fresh = realLife(after).filter((n) => !had.has(n.id))
      expect(fresh.length).toBeLessThanOrEqual(1)
      for (const n of fresh) {
        told.push(n.id)
        expect(n.date <= after.clock.date).toBe(true)
      }
      expect(tickerStories(after).filter((n) => n.kind === 'REAL_LIFE').length).toBeLessThanOrEqual(REAL_LIFE.maxOnTicker)
      // Only the outside world.
      expect(tickerStories(after).every((n) => n.ticker)).toBe(true)
    })
    expect(told.length).toBeGreaterThan(10)
    expect(new Set(told).size).toBe(told.length)
  }, 300_000)

  it('looks back only on 25, 50, 75 and 100 year anniversaries, without the grim stories (Jeff, Dec 29)', () => {
    let s = { ...start(1983, 28, 'denver-co'), id: 'look-back' }
    const grim = new Set(REAL_LIFE_STORIES.filter((x) => x.grim).map((x) => x.id))
    const told: string[] = []
    let quiet = 0
    for (let i = 0; i < 104; i++) {
      const since = s.clock.date
      const had = new Set(realLife(s).map((n) => n.id))
      s = tellRealLife({ ...s, clock: { ...s.clock, date: addDays(since, 7) } }, since)
      const n = realLife(s).find((x) => !had.has(x.id))
      if (!n) quiet++
      else told.push(n.id)
      if (!n?.lookBack) continue
      const years = Number(s.clock.date.slice(0, 4)) - n.lookBack
      // A week can run over New Year's.
      expect([25, 50, 75, 100].some((y) => years === y || years === y + 1)).toBe(true)
      expect(n.id.endsWith('@25') || n.id.endsWith('@50') || n.id.endsWith('@75') || n.id.endsWith('@100')).toBe(true)
      expect(grim.has(n.id.replace('real-life-', '').split('@')[0]!)).toBe(false)
    }
    expect(new Set(told).size).toBe(told.length)
    expect(quiet).toBeGreaterThan(0)
  })

  it('tells an anniversary in the week it falls, and again 25 years later', () => {
    const base = start(1966, 24, 'atlanta-ga')
    const story = REAL_LIFE_STORIES.find((x) => !x.grim && x.date?.length === 10 && x.date.slice(0, 4) < '1960' && x.date.slice(5) > '01-10' && x.date.slice(5) !== '02-29')!
    // Everything else told, on every anniversary.
    const others = REAL_LIFE_STORIES.filter((x) => x.id !== story.id).flatMap((x) => [x.id, ...REAL_LIFE.anniversaries.map((y) => `${x.id}@${y}`)])
    const year = Number(story.date!.slice(0, 4))
    const at = (years: number, days: number, shown: string[] = []): GameState => ({
      ...base, clock: { ...base.clock, date: addDays(`${year + years}${story.date!.slice(4)}`, days) }, events: { ...base.events, realLifeShown: [...others, story.id, ...shown] },
    })
    const tell = (s: GameState) => pickRealLife(s, addDays(s.clock.date, -7))
    expect(tell(at(50, 2))).toEqual({ story, years: 50 })
    expect(tell(at(50, -1))).toBeNull()
    expect(tell(at(50, 9))).toBeNull()
    expect(tell(at(49, 2))).toBeNull()
    expect(tell(at(50, 2, [`${story.id}@50`]))).toBeNull()
    expect(tell(at(75, 2, [`${story.id}@50`]))?.years).toBe(75)
  })

  it('a story leaves when opened, after two weeks, or when a newer one needs its place', () => {
    const base = start(1966, 24, 'atlanta-ga')
    let s = base
    const on = (x: GameState, days: number): GameState => ({ ...x, clock: { ...x.clock, date: addDays(base.clock.date, days) } })
    // Some days have nothing to tell.
    let last = 0
    while (realLife(s).length < 4 && last < 60) { last++; s = tellRealLife(on(s, last), addDays(base.clock.date, last - 1)) }
    expect(realLife(s)).toHaveLength(4)
    const up = tickerStories(s)
    expect(up).toHaveLength(REAL_LIFE.maxOnTicker)
    const read = readNews(s, up[0]!.id)
    expect(tickerStories(read).map((n) => n.id)).toEqual(up.slice(1).map((n) => n.id))
    expect(read.events.news.some((n) => n.id === up[0]!.id)).toBe(true)
    expect(tickerStories(on(s, last + REAL_LIFE.days + 1))).toHaveLength(0)
  })

  it('a seasonal light story runs only when its month has come, even if the calendar jumps over it', () => {
    const base = start(1966, 24, 'atlanta-ga')
    const story = REAL_LIFE_STORIES.find((x) => x.light && x.month === 12 && x.from === 1975)!
    // Everything else already told.
    const only = { ...base, events: { ...base.events, realLifeShown: REAL_LIFE_STORIES.filter((x) => x.id !== story.id).flatMap((x) => [x.id, ...REAL_LIFE.anniversaries.map((y) => `${x.id}@${y}`)]) } }
    const at = (date: string): GameState => ({ ...only, clock: { ...only.clock, date } })
    expect(pickRealLife(at('1975-07-28'), '1975-07-01')).toBeNull()
    expect(pickRealLife(at('1976-03-01'), '1975-11-20')?.story.id).toBe(story.id)
    expect(realLife(tellRealLife(at('1976-03-01'), '1975-11-20'))[0]!.date).toBe('1975-12')
    expect(pickRealLife(at('1977-03-01'), '1976-11-20')).toBeNull()
  })

  it('outside changes get their two weeks from when the player sees them', () => {
    const s = start(1920, 14, 'canton-oh')
    const item = { id: 'x', headline: 'H', description: '', category: 'innovation', year: 1920, phase: 'StartOfLeagueYear', date: '1920-03-05', display: 'normal', presentedIn: '', relevance: 1, ticker: 'changes' } as NewsItem
    const t = startTickerClock({ ...s, events: { ...s.events, news: [item] } })
    expect(t.events.news[0]!.expires).toBe(addDays(s.clock.date, REAL_LIFE.days))
  })
})
