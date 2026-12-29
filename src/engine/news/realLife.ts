import { NEWS_UI, REAL_LIFE } from '@/data/news'
import { REAL_LIFE_STORIES, type RealLifeStory } from '@/data/realLife'
import type { NewsItem } from '@/types/events'
import type { GameState } from '@/types/game'
import { addDays, monthOf, yearOf } from '../calendar/dates'
import { phaseKey } from '../events/engine'
import { keyedRng } from '../staff/staff'

// Real-life stories for the ticker (Jeff, Dec 15). At most one new story each time the game
// advances: one dated to the time just covered if there is one; otherwise the anniversary of an
// earlier one; otherwise, some of the time, a light or undated one. Earlier history is told only
// on its 25th, 50th, 75th or 100th anniversary (Jeff, Dec 29: it was too much). None is told
// twice, except on another anniversary, and they never touch the game: their random draws are
// their own.

/** The first day a story can run: a month-only date waits for the end of its month, so it's never early. */
const runsOn = (date: string) => (date.length === 7 ? `${date}-28` : date)

/**
 * The date in the game's present on which an earlier story has an anniversary in the time just
 * covered, or null. A story known only by its year has the whole anniversary year.
 */
function anniversary(x: RealLifeStory, since: string, date: string): { date: string; years: number } | null {
  if (x.grim || !x.date) return null
  for (const years of REAL_LIFE.anniversaries) {
    const day = `${yearOf(x.date) + years}${x.date.slice(4)}`
    if (day.length === 4 ? day === date.slice(0, 4) : runsOn(day) > since && runsOn(day) <= date) return { date: day, years }
  }
  return null
}

/** How a telling is remembered: each anniversary of a story is its own. */
const tellingId = (x: RealLifeStory, years: number) => (years ? `${x.id}@${years}` : x.id)

const fits = (x: RealLifeStory, year: number) => (x.from ?? -Infinity) <= year && year <= (x.to ?? Infinity)
const isUndated = (x: RealLifeStory, date: string) => (x.light ? !x.month && fits(x, yearOf(date)) : x.date === date.slice(0, 4))

/**
 * The month ("1945-12") a seasonal light story runs in, if the time after `since` touched it, or
 * null. The calendar can jump from fall to March, so landing in the month isn't required.
 */
function seasonal(x: RealLifeStory, since: string, date: string): string | null {
  if (!x.light || !x.month) return null
  const last = yearOf(date) * 12 + monthOf(date) - 1
  for (let m = yearOf(since) * 12 + monthOf(since) - 1; m <= last; m++) {
    const year = Math.floor(m / 12)
    if ((m % 12) + 1 === x.month && fits(x, year)) return `${year}-${String(x.month).padStart(2, '0')}`
  }
  return null
}

const weight = (x: RealLifeStory) => (x.importance / 20) * (x.football ? REAL_LIFE.footballWeight : 1) * (x.grim ? REAL_LIFE.grimWeight : 1)

export interface RealLifeTelling {
  story: RealLifeStory
  /** Years since it happened; 0 when it is news. */
  years: number
}

/** The story to tell now, covering the time after `since`, or null. */
export function pickRealLife(s: GameState, since: string): RealLifeTelling | null {
  const shown = new Set(s.events.realLifeShown ?? [])
  const { date } = s.clock
  const rng = keyedRng(s.id, 'real-life', date, s.clock.phase)
  const open = REAL_LIFE_STORIES.filter((x) => !shown.has(x.id))
  const pick = (list: RealLifeTelling[]) => (list.length ? rng.pickWeighted(list.map((x) => [x, weight(x.story)] as const)) : null)
  const news = (list: RealLifeStory[]) => list.map((story) => ({ story, years: 0 }))

  const dated = pick(news(open.filter((x) => (x.date ? x.date.length > 4 && runsOn(x.date) > since && runsOn(x.date) <= date : seasonal(x, since, date)))))
  if (dated) return dated
  const past = REAL_LIFE_STORIES.flatMap((story) => {
    const a = anniversary(story, since, date)
    return a && !shown.has(tellingId(story, a.years)) ? [{ story, years: a.years }] : []
  })
  // An anniversary to the day comes once; football's first.
  const today = past.filter((x) => x.story.date!.length > 4)
  const back = pick(today.filter((x) => x.story.football)) ?? pick(today)
  if (back) return back
  // Nothing tied to this moment: often no story at all.
  return rng.next() < REAL_LIFE.undatedShare ? pick([...news(open.filter((x) => isUndated(x, date))), ...past]) : null
}

/** Add the next real-life story to the news and the ticker, replacing the oldest beyond the limit. */
export function tellRealLife(s: GameState, since: string): GameState {
  const telling = pickRealLife(s, since)
  if (!telling) return s
  const { story: x, years } = telling
  const item: NewsItem = {
    id: `real-life-${tellingId(x, years)}`,
    headline: x.headline,
    description: [x.body, x.why].filter(Boolean).join('\n\n'),
    category: 'world',
    fromRealLife: true,
    kind: 'REAL_LIFE',
    ticker: x.football ? 'football' : 'life',
    ...(years ? { lookBack: yearOf(x.date!) } : {}),
    year: s.clock.leagueYear,
    phase: s.clock.phase,
    date: x.date ?? seasonal(x, since, s.clock.date) ?? s.clock.date,
    display: 'normal',
    presentedIn: phaseKey(s.clock.leagueYear, s.clock.phase),
    relevance: x.importance,
    expires: addDays(s.clock.date, REAL_LIFE.days),
  }
  let waiting = 1
  const older = s.events.news.map((n) => {
    if (n.kind !== 'REAL_LIFE' || n.read || !n.expires || n.expires < s.clock.date) return n
    return ++waiting > REAL_LIFE.maxOnTicker ? { ...n, expires: addDays(s.clock.date, -1) } : n
  })
  // The history keeps its usual length, plus any dialog still waiting.
  const news = [item, ...older].filter((n, i) => i < NEWS_UI.recentRetention || s.events.dialogQueue.includes(n.id))
  return { ...s, events: { ...s.events, news, realLifeShown: [...(s.events.realLifeShown ?? []), tellingId(x, years)] } }
}

/** Outside news that came up while advancing counts its days from when the player first sees it. */
export function startTickerClock(s: GameState): GameState {
  if (!s.events.news.some((n) => n.ticker && !n.expires)) return s
  const expires = addDays(s.clock.date, REAL_LIFE.days)
  return { ...s, events: { ...s.events, news: s.events.news.map((n) => (n.ticker && !n.expires ? { ...n, expires } : n)) } }
}

/** What the ticker shows: outside news not yet opened or expired, newest first. */
export const tickerStories = (s: GameState): NewsItem[] =>
  s.events.news.filter((n) => n.ticker && !n.read && !!n.expires && n.expires >= s.clock.date)

/** The player opened a story: it leaves the ticker and stays in the news history. */
export function readNews(s: GameState, id: string): GameState {
  if (!s.events.news.some((n) => n.id === id && n.ticker && !n.read)) return s
  return { ...s, events: { ...s.events, news: s.events.news.map((n) => (n.id === id ? { ...n, read: true } : n)) } }
}
