import { UNBUILT_PHASES } from '@/data/calendar'
import { REVIEW } from '@/data/news'
import type { NewsItem } from '@/types/events'
import { PHASES, PHASE_TITLES, type GameState, type Phase } from '@/types/game'
import type { Review, ReviewGroup, ReviewHeadline } from '@/types/review'
import { weekName } from '@/utils/weekLabel'
import { teamFullName } from '../league/teamNames'
import { positionLabel } from '../league/positions'
import { leagueHeadlines, ownHeadline, seasonHeadline } from './headlines'

// The review after a Game Week or a phase (Jeff, Dec 15). It compares the game before and after
// advancing and reads the news published since the last review. It changes nothing but `review`.

/** Staff moves the owner made himself aren't news to him. */
const STAFF_MOVES = new Set(['COORDINATOR_PROMOTED', 'STAFF_DISMISSED'])
const STAFF_NEWS = new Set([...STAFF_MOVES, 'STAFF_RETIRED', 'HIGHEST_PAID_COACH', 'STAFF_TENURE'])

/** "Start of League Year in Review" made no sense (Jeff, Dec 30): it's the news as the new year opens. */
const PHASE_REVIEW: Partial<Record<Phase, string>> = { StartOfLeagueYear: 'New Year News' }

/** Phases whose weeks were each reviewed, and Training Camp with its own: what's left over waits for the next review. */
const NO_REVIEW = new Set<Phase>(['TrainingCamp', 'Preseason', 'Playoffs', 'Championship'])

const PHASE_BEFORE = (s: GameState) => ({ year: s.clock.leagueYear, at: PHASES.indexOf(s.clock.phase) })
/** Whether advancing from `a` to `b` finished this phase of `a`'s League Year. */
const finished = (a: GameState, b: GameState, phase: Phase) => {
  const [x, y] = [PHASE_BEFORE(a), PHASE_BEFORE(b)]
  const p = PHASES.indexOf(phase)
  return x.at <= p && (y.year > x.year || y.at > p)
}

function newStories(before: GameState, after: GameState): NewsItem[] {
  const through = before.review?.newsThrough
  const news = after.events.news
  const i = through ? news.findIndex((n) => n.id === through) : -1
  if (i >= 0) return news.slice(0, i)
  const had = new Set(before.events.news.map((n) => n.id))
  return news.filter((n) => !had.has(n.id))
}

/** Veterans who signed with a new club this year, best paid first. */
function signings(s: GameState): string[] {
  const year = s.clock.leagueYear
  const traded = new Set(s.acquisition.trades.flatMap((t) => [...t.a.players, ...t.b.players]))
  const name = new Map(s.franchises.map((f) => [f.id, f.name]))
  return s.players
    .filter((p) => p.teamId && p.teamId !== s.userFranchiseId && p.contract?.startYear === year && !traded.has(p.id))
    .map((p) => ({ p, from: s.stats.players[p.id]?.at(-1)?.teamId }))
    .filter((x) => x.from && x.from !== x.p.teamId)
    .sort((a, b) => b.p.contract!.salary - a.p.contract!.salary)
    .slice(0, REVIEW.signings)
    .map(({ p, from }) => `${p.firstName} ${p.lastName} (${positionLabel(s, p.position)}) to ${name.get(p.teamId!)}${name.has(from!) ? ` from ${name.get(from!)}` : ''}`)
}

function draftPicks(s: GameState): string[] {
  const name = new Map(s.franchises.map((f) => [f.id, f.name]))
  return (s.acquisition.draft?.selections ?? [])
    .filter((x) => x.playerId)
    .slice(0, REVIEW.draftPicks)
    .flatMap((x) => {
      const p = s.players.find((q) => q.id === x.playerId)
      return p ? [`${x.overall}. ${name.get(x.teamId)}: ${p.firstName} ${p.lastName} (${positionLabel(s, p.position)})`] : []
    })
}

function retirements(before: GameState, after: GameState): string[] {
  const had = new Set(before.retired.map((r) => r.id))
  const was = new Map(before.players.map((p) => [p.id, p]))
  return after.retired
    .filter((r) => r.kind === 'player' && !had.has(r.id) && (r.seasons ?? 0) >= REVIEW.retirementSeasons)
    .sort((a, b) => (was.get(b.id)?.fame ?? 0) - (was.get(a.id)?.fame ?? 0))
    .slice(0, REVIEW.retirements)
    .map((r) => {
      const team = before.franchises.find((f) => f.id === was.get(r.id)?.teamId)
      return `${r.firstName} ${r.lastName}${r.position ? ` (${positionLabel(before, r.position)})` : ''}${team ? `, ${team.name}` : ''}, after ${r.seasons} seasons`
    })
}

/** "and 3 more" at the end of a long group. */
const MORE = /^and (\d+) more$/

/** A group's items, newest first, cut to size; `earlier` is the same group from the weeks before. */
function groupItems(items: string[], earlier: string[]): string[] {
  const cut = Number(earlier.at(-1)?.match(MORE)?.[1] ?? 0)
  const all = [...items, ...(cut ? earlier.slice(0, -1) : earlier)]
  const over = Math.max(0, all.length - REVIEW.groupItems) + cut
  return over ? [...all.slice(0, REVIEW.groupItems), `and ${over} more`] : all
}

/** `continued`: one of several weeks played in a row (Jeff, Dec 28). Its review keeps the desk and league moves of the weeks before, which the owner hasn't seen. */
export function withReview(before: GameState, after: GameState, continued = false): GameState {
  const { year, phase, week } = { year: before.clock.leagueYear, phase: before.clock.phase, week: before.clock.gameWeek }
  const played = after.season?.lastWeek?.key
  // One Game Week gets a week's review; anything else (a phase, or several weeks at once) a phase's.
  const isWeek = !!played && played !== before.season?.lastWeek?.key && played === `${year}:${phase}:${week}`
  if (!isWeek && NO_REVIEW.has(phase)) return after
  const me = after.userFranchiseId
  const mine = (n: NewsItem) => n.teamId === me
  // Outside news is the ticker's, and game stories are written here.
  const stories = newStories(before, after).filter((n) => !n.ticker && !n.week)

  const told = Object.fromEntries(Object.entries(before.review?.told ?? {}).map(([k, ago]) => [k, ago + 1]).filter(([, ago]) => (ago as number) <= REVIEW.repeatAfter))
  let headlines: ReviewHeadline[] = []
  if (isWeek) {
    const own = ownHeadline(after)
    const rest = leagueHeadlines(after, own ? REVIEW.weekHeadlines : REVIEW.weekHeadlinesIdle, told)
    headlines = [...(own ? [own] : []), ...rest.headlines]
    for (const k of rest.keys) told[k] = 0
  } else if (phase === 'RegularSeason') {
    const done = seasonHeadline(after)
    if (done) headlines = [done]
  }

  const desk: string[] = []
  const trades: string[] = []
  const staff: string[] = []
  const people: string[] = []
  const lights: NewsItem[] = []
  const big: NewsItem[] = []
  for (const n of stories) {
    if (n.kind === 'TRADE') {
      if (!mine(n)) trades.push(n.headline)
    } else if (n.kind === 'RULE_PROPOSAL') desk.push(n.id)
    else if (STAFF_NEWS.has(n.kind ?? '')) {
      if (!mine(n)) staff.push(n.headline)
      else if (!STAFF_MOVES.has(n.kind!)) desk.push(n.id)
    } else if (n.light && !n.consequence) lights.push(n)
    else if (mine(n) && n.display === 'normal') desk.push(n.id)
    // The title game's own review already told it.
    else if (n.kind === 'LEAGUE_CHAMPION' && before.yearPlan && !before.yearPlan.phases.Championship.skipped) continue
    else if (n.display !== 'normal' || n.category === 'league') big.push(n)
    else people.push(n.headline)
  }
  big.sort((a, b) => Number(b.kind === 'LEAGUE_CHAMPION') - Number(a.kind === 'LEAGUE_CHAMPION') || Number(b.display !== 'normal') - Number(a.display !== 'normal') || b.relevance - a.relevance)
  const room = isWeek ? 1 : REVIEW.phaseHeadlines
  headlines.push(...big.slice(0, room).map((n) => ({ headline: n.headline, text: n.description, newsId: n.id })))
  people.unshift(...big.slice(room).map((n) => n.headline))

  const unseen = continued ? before.review : null
  if (unseen) desk.unshift(...unseen.desk)
  const light = [...lights].sort((a, b) => Number(mine(b)) - Number(mine(a)) || b.relevance - a.relevance)[0]?.id ?? unseen?.light

  const groups: ReviewGroup[] = [
    // Headlines of the weeks before, the owner's own games among them.
    { label: 'Earlier weeks', items: unseen?.kind === 'week' ? unseen.headlines.map((h) => h.headline) : [] },
    { label: 'Trades', items: trades },
    { label: 'Signings', items: finished(before, after, 'FreeAgency') ? signings(after.clock.leagueYear === year ? after : { ...after, clock: { ...after.clock, leagueYear: year } }) : [] },
    { label: 'Draft', items: finished(before, after, 'Draft') ? draftPicks(after) : [] },
    { label: 'Staff', items: staff },
    { label: 'Retirements', items: finished(before, after, 'EndOfLeagueYear') ? retirements(before, after) : [] },
    { label: 'In the news', items: people },
  ]
    .map((x) => ({ ...x, items: groupItems(x.items, unseen?.around.find((e) => e.label === x.label)?.items ?? []) }))
    .filter((x) => x.items.length)

  const through = after.events.news[0]?.id ?? null
  // Nothing to report: keep the last review, but don't report its stories again.
  if (!headlines.length && !desk.length && !groups.length && !lights.length) {
    return before.review ? { ...after, review: { ...before.review, told, newsThrough: through } } : after
  }
  // More than one phase the owner would have stopped in.
  const several = PHASES.slice(PHASES.indexOf(phase) + 1, Math.max(0, PHASES.indexOf(after.clock.phase))).some((p) => !UNBUILT_PHASES.includes(p) && !after.yearPlan?.phases[p].skipped)
  const review: Review = {
    key: isWeek ? played! : `${year}:${phase}`,
    kind: isWeek ? 'week' : 'phase',
    title: isWeek ? `${weekName(phase, week)} in Review` : several ? 'Offseason in Review' : (PHASE_REVIEW[phase] ?? `${PHASE_TITLES[phase]} in Review`),
    date: isWeek ? (after.season!.games.find((g) => g.id === after.season!.lastWeek!.results[0]?.gameId)?.date ?? after.clock.date) : after.clock.date,
    headlines,
    desk,
    around: groups,
    ...(light ? { light } : {}),
    told,
    newsThrough: through,
  }
  return { ...after, review }
}

/** "4-2" for the scoreboard, after the week's games; empty outside the regular season. */
export function recordOf(s: GameState, id: string): string {
  const t = s.season?.standings[id]
  return t && t.games ? `${t.wins}-${t.losses}${t.ties ? `-${t.ties}` : ''}` : ''
}

export const scoreboardName = (s: GameState, id: string): string => {
  const f = s.franchises.find((x) => x.id === id)
  if (!f) return id
  return s.franchises.filter((x) => x.name === f.name).length > 1 ? teamFullName(f) : f.name
}
