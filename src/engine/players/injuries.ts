import { INJURIES, type InjuryPhrase } from '@/data/injuries'
import type { GameState } from '@/types/game'
import type { PlayerUnavailability, Position } from '@/types/people'
import { daysBetween } from '../calendar/dates'
import { createRng } from '../util/rng'

/**
 * What happened to him, to finish "Jim Smith ...": picked from what fits how long he is out, the
 * year and his position. The same injury reads the same everywhere, and nothing is stored.
 */
export function injuryPhrase(playerId: string, date: string, days: number, position?: Position | null): string {
  const year = Number(date.slice(0, 4))
  const list = INJURIES.find((x) => days <= x.days)!.what
    .map((x): InjuryPhrase => (typeof x === 'string' ? { text: x } : x))
    .filter((x) => year >= (x.from ?? 0) && year <= (x.until ?? Infinity) && (!x.at || (!!position && x.at.includes(position))))
  let h = 17
  for (const c of `${playerId}|${date}`) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return createRng(h).pick(list).text
}

/** "about 2 weeks", "a week"; under a week, he'll be ready for the next game. */
export const weeksOut = (days: number) => { const n = Math.max(1, Math.round(days / 7)); return n === 1 ? 'about a week' : `about ${n} weeks` }

/** A short stay on the sideline in Training Camp, which costs him no game, can be a silly one. */
export const campDays = (days: number) => (days <= 10 ? 6 : days)

const phraseOf = (id: string, u: PlayerUnavailability, position: Position) => {
  const days = daysBetween(u.startDate, u.expirationDate!)
  return injuryPhrase(id, u.startDate, u.sourceId?.startsWith('camp-') ? campDays(days) : days, position)
}

/** What is wrong with a player who is out now, and when he should be back; null when he's fit. */
export function currentInjury(s: GameState, playerId: string): { what: string; back: string } | null {
  const p = s.players.find((x) => x.id === playerId)
  const at = s.clock.date
  const u = p?.unavailability.filter((x) => x.type === 'INJURY' && x.expirationDate && x.startDate <= at && at < x.expirationDate).sort((a, b) => b.expirationDate!.localeCompare(a.expirationDate!))[0]
  return p && u ? { what: phraseOf(p.id, u, p.position), back: u.expirationDate! } : null
}
