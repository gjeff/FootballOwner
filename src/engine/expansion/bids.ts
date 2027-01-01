import { getCity } from '@/data/cities'
import { BIDS } from '@/data/expansion'
import type { GameState, PendingDecision } from '@/types/game'
import { expansionBlocked, lastGrowth, suggestedHomes } from './plan'

// Investors who want a club (Jeff, Dec 31). They are late on purpose: whether the league should grow is
// for the owner to see for himself. Each New Year the cities that are good places for a club are
// noted; only one that has been waiting for years brings someone forward, one city at a time.

export const BID_KIND = 'expansionBid'
const COOL = 'expansionBid'

export function considerBids(start: GameState): GameState {
  if (start.options.standardCities || expansionBlocked(start)) return start
  const year = start.clock.leagueYear
  const best = suggestedHomes(start).filter((c) => c.grade === 'great' || c.grade === 'good')
  const known = start.league.readyCities ?? {}
  const readyCities = Object.fromEntries(best.map((c) => [c.there.cityId, known[c.there.cityId] ?? year]))
  const s: GameState = { ...start, league: { ...start.league, readyCities } }

  // One question about the map a year: a club that should move comes first.
  if (s.decisions.some((d) => d.kind === BID_KIND || d.kind === 'relocationAdvice')) return s
  const cool = s.events.suggestionCooldowns
  if ((cool[COOL] ?? 0) > year || year - lastGrowth(s) < BIDS.overdue) return s
  const books = s.franchises.map((f) => s.finances[f.id]?.history.at(-1)).filter((r) => r !== undefined)
  if (!books.length || books.filter((r) => r.profit > 0).length < BIDS.healthy * books.length) return s
  const bid = best.find((c) => year - readyCities[c.there.cityId]! >= BIDS.overdue)
  if (!bid) return s
  const d: PendingDecision = {
    id: `bid-${year}`, kind: BID_KIND, mandatory: false, createdOn: s.clock.date, expiresOn: s.yearPlan?.phases.FreeAgency.start,
    refs: { cityId: bid.there.cityId },
  }
  return { ...s, decisions: [...s.decisions, d], events: { ...s.events, suggestionCooldowns: { ...cool, [COOL]: year + BIDS.again } } }
}

/** The New Year is over, or the league has just grown: they go home. */
export const dropBids = (s: GameState): GameState => (s.decisions.some((d) => d.kind === BID_KIND) ? { ...s, decisions: s.decisions.filter((d) => d.kind !== BID_KIND) } : s)

export const bidText = (d: PendingDecision) => `A group of investors in ${getCity(String(d.refs.cityId)).name} would like to own a club.`
