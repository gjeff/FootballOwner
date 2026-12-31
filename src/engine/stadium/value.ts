import { STADIUM_VALUE } from '@/data/stadium'
import type { GameState } from '@/types/game'
import type { Stadium, StadiumBook } from '@/types/finance'
import { priceLevel } from '../finance/economy'
import { constructionCost } from './stadium'

// What an owned stadium is worth (Jeff, Dec 30): most of what it cost on day one, then a straight
// line down over its expected life to a small final value that keeps up with prices. Good upkeep
// and renovations stretch the life. Money already spent is what counts, not today's prices.

type Economy = Pick<GameState, 'economy'>

/** The books of a stadium just built for this much. */
export const newBook = (s: Economy, year: number, cost: number): StadiumBook => ({
  value: Math.round(cost * STADIUM_VALUE.dayOne),
  left: STADIUM_VALUE.life,
  final: (cost * STADIUM_VALUE.final) / priceLevel(s, year),
})

/** What it will still be worth at the end of its life, at this year's prices. */
export const finalValue = (s: Economy, year: number, book: StadiumBook) => Math.round(book.final * priceLevel(s, year))

/** One year older: straight line toward the final value. Less than a year is used up when it is well kept (`trend`, +6 at Lavish), more when it is let go. */
export function age(s: Economy, year: number, book: StadiumBook, trend = 0): StadiumBook {
  const used = Math.min(book.left, Math.min(STADIUM_VALUE.use.most, Math.max(STADIUM_VALUE.use.least, 1 - trend * STADIUM_VALUE.use.perTrend)))
  const end = finalValue(s, year, book)
  const value = book.left > used ? Math.round(book.value - ((book.value - end) * used) / book.left) : end
  return { ...book, value: Math.max(value, end), left: Math.round((book.left - used) * 10) / 10 }
}

/** Money put into the building: it adds to the value as a new one would, and a renovation adds years. */
export function invest(s: Economy, year: number, book: StadiumBook, cost: number, years = 0): StadiumBook {
  const more = newBook(s, year, cost)
  return { value: book.value + more.value, left: Math.min(STADIUM_VALUE.life, book.left + years), final: book.final + more.final }
}

/** A stadium's books, worked out from its age when nobody has kept any (an existing league's, or an older save's). */
export function bookOf(s: Economy, st: Stadium, year: number): StadiumBook {
  if (st.book) return st.book
  const years = Math.max(0, year - st.yearBuilt)
  const cost = constructionCost(s, st.yearBuilt, st.capacity, Math.max(st.quality, 50))
  const fresh = newBook(s, st.yearBuilt, cost)
  const left = Math.max(0, STADIUM_VALUE.life - years)
  const end = finalValue(s, year, fresh)
  return { ...fresh, left, value: Math.max(end, Math.round(end + ((fresh.value - end) * left) / STADIUM_VALUE.life)) }
}
