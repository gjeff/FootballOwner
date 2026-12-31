import { DISCOVERY_CONDITIONS, type DiscoveryCondition, type Pressure } from '@/data/rules/discovery'
import type { GameState } from '@/types/game'
import { CREDIT_RATINGS } from '@/types/finance'
import { relativePlayerValue } from '../finance/salaries'
import { leagueReferenceCapability } from '../league/universe/ratings'
import { fireEvent } from '../events/engine'
import { createRng } from '../util/rng'
import { regularSeasonGames } from './competition'
import { optionRule, startingGateEvents } from './rules'

// Conditional rule discoveries (Draft 14 discovery gates; Events Draft 4 Discovery Conditions).
// Unlike dated discoveries, these depend on how the league is doing: lopsided standings make a
// draft thinkable, money troubles a salary cap, a tie at the top a championship game. A
// discovery only makes a rule available; it never enacts it. Chances are provisional
// (data/rules/discovery.ts).

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
const median = (xs: number[]) => {
  const a = [...xs].sort((x, y) => x - y)
  return a.length ? (a[Math.floor((a.length - 1) / 2)]! + a[Math.ceil((a.length - 1) / 2)]!) / 2 : 0
}
const sum = (o: Record<string, number>) => Object.values(o).reduce((t, v) => t + v, 0)
const winPct = (w: number, l: number, t: number) => (w + l + t ? (w + t / 2) / (w + l + t) : 0.5)

/** Last completed year's books for each active franchise that has one. */
function lastYear(s: GameState) {
  return s.franchises.map((f) => s.finances[f.id]?.history.at(-1)).filter((r) => r !== undefined)
}

/** This season's standings (End of League Year), best first, as winning percentages. */
function standings(s: GameState): number[] {
  const year = s.clock.leagueYear
  return s.franchises
    .map((f) => f.seasons.find((x) => x.year === year))
    .filter((x) => x !== undefined)
    .map((x) => winPct(x.wins, x.losses, x.ties))
    .sort((a, b) => b - a)
}

/** Each pressure as a 0-1 reading of the league now. */
export function pressure(s: GameState, p: Pressure): number {
  const books = lastYear(s)
  switch (p) {
    case 'standingsImbalance': {
      const pcts = s.franchises.map((f) => {
        const recent = f.seasons.slice(-3)
        return winPct(...([0, 1, 2].map((i) => recent.reduce((t, x) => t + [x.wins, x.losses, x.ties][i]!, 0)) as [number, number, number]))
      })
      const mean = pcts.reduce((t, v) => t + v, 0) / Math.max(pcts.length, 1)
      const sd = Math.sqrt(pcts.reduce((t, v) => t + (v - mean) ** 2, 0) / Math.max(pcts.length, 1))
      return clamp01((sd - 0.15) / 0.2)
    }
    case 'leagueSize':
      return clamp01((s.franchises.length - 6) / 10)
    case 'financialDistress':
      return books.length ? books.filter((r) => r.profit < 0).length / books.length : 0
    case 'compensationPressure': {
      const revenue = books.reduce((t, r) => t + sum(r.revenue), 0)
      const players = books.reduce((t, r) => t + (r.expenses.players ?? 0), 0)
      return revenue > 0 ? clamp01((players / revenue - 0.5) / 0.3) : 0
    }
    case 'externalPrecedent':
      return s.clock.leagueYear >= 1983 ? 1 : 0
    case 'salarySpread': {
      const reference = leagueReferenceCapability(s)
      const values = s.players.filter((x) => x.teamId).map((x) => relativePlayerValue(x, reference))
      const m = median(values)
      return m > 0 ? clamp01((Math.max(...values) / m - 2) / 3) : 0
    }
    case 'revenueSpread': {
      const revenues = books.map((r) => sum(r.revenue))
      const m = median(revenues)
      return m > 0 ? clamp01((Math.max(...revenues) / m - 1.5) / 1.5) : 0
    }
    case 'sustainedLosses': {
      const runs = s.franchises.map((f) => s.finances[f.id]?.history.slice(-2) ?? [])
      const eligible = runs.filter((h) => h.length === 2)
      return eligible.length ? eligible.filter((h) => h.every((r) => r.profit < 0)).length / eligible.length : 0
    }
    case 'poorCredit': {
      const poor = CREDIT_RATINGS.indexOf('CCC')
      return books.length ? books.filter((r) => CREDIT_RATINGS.indexOf(r.creditRating) >= poor).length / books.length : 0
    }
    case 'laborDissatisfaction':
      return clamp01((50 - (s.leagueFinances?.labor.relations ?? 50)) / 50)
    case 'lowPay': {
      const pay = s.leagueFinances?.labor.salaryReference?.averageSalary ?? 0
      const earnings = s.economy.nationalEarnings
      return pay > 0 && earnings > 0 ? clamp01(1 - pay / earnings) : 0
    }
    case 'prosperity':
      return clamp01(s.economy.actual.growth / 0.04)
    case 'seasonLength':
      return clamp01((regularSeasonGames(s) - 8) / 8)
    case 'safetyConcern': {
      const year = s.clock.leagueYear
      return s.worldEvents.schedule.some((e) => e.type === 'safetyConcern' && e.startYear <= year && year < e.startYear + e.profile.length) ? 1 : 0
    }
    case 'tiedLeaders': {
      const [a, b] = standings(s)
      if (a === undefined || b === undefined) return 0
      return a === b ? 1 : a - b <= 1 / Math.max(regularSeasonGames(s), 1) ? 0.5 : 0
    }
    case 'deservingExcluded': {
      const [, b, c] = standings(s)
      if (b === undefined || c === undefined) return 0
      return b === c ? 1 : b - c <= 1 / Math.max(regularSeasonGames(s), 1) ? 0.5 : 0
    }
    case 'divisions':
      return optionRule(s, 'DIVISION_STRUCTURE', 'Single League') === 'Single League' ? 0 : 1
  }
}

/** This year's chance of a discovery, 0 if it can't happen yet. */
export function discoveryChance(s: GameState, c: DiscoveryCondition): number {
  if (s.events.completed[c.event] || s.clock.leagueYear < c.earliestYear) return 0
  if (!c.requires.every((id) => s.events.completed[id])) return 0
  if (c.latestYear !== undefined && s.clock.leagueYear >= c.latestYear) return 1
  const terms = (Object.entries(c.weights) as [Pressure, number][]).map(([p, w]) => w * pressure(s, p))
  const push = c.combine === 'paths' ? Math.max(0, ...terms) : terms.reduce((t, v) => t + v, 0)
  return Math.min(c.cap, c.base + push)
}

/**
 * Discoveries the league has no need to make: what its rulebook already uses, whatever had to be
 * known before that, and anything long since common knowledge. Noted without news, so a league
 * that has always had playoffs isn't told a title game is possible (Jeff, Dec 31).
 */
export function noteKnown(s: GameState): GameState {
  const known = new Set(startingGateEvents(s.rules.enacted))
  for (const c of DISCOVERY_CONDITIONS) if (c.latestYear !== undefined && s.clock.leagueYear > c.latestYear) known.add(c.event)
  const before = (id: string) => {
    for (const need of DISCOVERY_CONDITIONS.find((c) => c.event === id)?.requires ?? []) if (!known.has(need)) { known.add(need); before(need) }
  }
  for (const id of [...known]) before(id)
  const fresh = DISCOVERY_CONDITIONS.map((c) => c.event).filter((id) => known.has(id) && !s.events.completed[id])
  if (!fresh.length) return s
  const year = s.clock.leagueYear - 1
  const completed = { ...s.events.completed }
  for (const id of fresh) completed[id] = { occurrenceCount: 1, firstOccurrenceYear: year, lastOccurrenceYear: year }
  return { ...s, events: { ...s.events, completed } }
}

function discover(start: GameState, when: DiscoveryCondition['when']): GameState {
  const s = noteKnown(start)
  const rng = createRng(s.rngState)
  const found = DISCOVERY_CONDITIONS.filter((c) => c.when === when && rng.next() < discoveryChance(s, c))
  // Trading players used to be one of these. Its draw is kept so a seed plays out as before.
  if (when === 'StartOfLeagueYear') rng.next()
  let next: GameState = { ...s, rngState: rng.state() }
  for (const c of found) next = fireEvent(next, c.event)
  return next
}

/** Start of League Year: discoveries judged on the year just completed. */
export const discoverAtYearStart = (s: GameState) => discover(s, 'StartOfLeagueYear')
/** End of League Year, once the season is recorded: discoveries judged on the standings. */
export const discoverAtYearEnd = (s: GameState) => discover(s, 'EndOfLeagueYear')
