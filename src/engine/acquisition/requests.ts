import { TRADES } from '@/data/acquisition'
import type { TradeProposal } from '@/types/acquisition'
import type { GameState } from '@/types/game'
import type { Position } from '@/types/people'
import { isAvailable, today } from '../league/availability'
import { startersFor } from '../scouting/perception'
import { applySalaryLimits, contractYears, coversYear, guaranteeRule, signPlayer } from './contracts'
import { freeAgentTerms } from './market'
import { acceptableSalary, annualWorth, certaintyOf, negotiatedSalary, openBook, pricing, relativeOf, roleOf, valueOf } from './pricing'
import { bestPackage, executeTrade, tradeCtx, tradeNet, tradesOpen, tradeValid } from './trades'

// The owner's requests (Player Acquisition §7): Explore Trade Offers and Explore Contract
// Extension from a player's card, Explore Positional Upgrades from the Roster. Results come back
// at once, a report of nothing worthwhile included, and nothing happens unless he accepts. They
// are worked out from the game as it stands, so asking again with nothing changed gives the same
// answer. Independent of Personnel Involvement.

export type Deal =
  | { kind: 'trade'; trade: TradeProposal; /** The owner's GM's view of his gain, in average salaries. */ net: number }
  | { kind: 'sign'; playerId: string; salary: number; years: number; role: number; net: number }
  | { kind: 'extend'; playerId: string; salary: number; years: number; net: number }

export interface RequestResult {
  deals: Deal[]
  /** Why there is nothing to show, when there isn't. */
  none: string | null
}

const owner = (s: GameState) => s.userFranchiseId

/** Offers other franchises would make for one of the owner's players, best (to his GM) first. */
export function exploreTradeOffers(s: GameState, playerId: string): RequestResult {
  const p = s.players.find((x) => x.id === playerId)
  if (!p || p.teamId !== owner(s)) return { deals: [], none: 'He is not on your roster.' }
  if (!tradesOpen(s)) return { deals: [], none: 'Trades are closed until the season is over.' }
  const ctx = tradeCtx(s)
  const deals: Deal[] = []
  for (const f of s.franchises) {
    if (f.id === owner(s)) continue
    // The other franchise builds the package it's happy with; the owner's GM gives his view.
    const pkg = bestPackage(s, ctx, f.id, owner(s), [playerId], { buyerMustGain: true, sellerMustGain: false })
    if (!pkg) continue
    deals.push({ kind: 'trade', trade: pkg.trade, net: pkg.netB })
  }
  deals.sort((a, b) => b.net - a.net)
  return { deals: deals.slice(0, TRADES.maxResults), none: deals.length ? null : 'No franchise would make a worthwhile offer for him right now.' }
}

/**
 * Extension terms (§7): a new contract from this season, longer than the one he has, at a salary
 * he accepts to stay (never a pay cut) and the GM would pay. Not offered past the age cliff or
 * when the GM wouldn't pay what he asks.
 */
export function exploreExtension(s: GameState, playerId: string): RequestResult {
  const p = s.players.find((x) => x.id === playerId)
  const year = s.clock.leagueYear
  if (!p || p.teamId !== owner(s) || !coversYear(p.contract, year)) return { deals: [], none: 'He has no current contract with you.' }
  const pr = pricing(s)
  const book = openBook(s, owner(s), Infinity)
  const value = valueOf(s, book, p)
  const depth = (book.depth.get(p.position) ?? []).filter((v) => v !== value)
  const role = roleOf(s, p.position, depth, value)
  const years = contractYears(s, owner(s), p, relativeOf(pr, value), certaintyOf(s, book, p))
  const left = p.contract!.endYear - year + 1
  if (years <= left) return { deals: [], none: `Your GM wouldn't sign him for longer than the ${left} season${left === 1 ? '' : 's'} he has left.` }
  const limit = annualWorth(s, pr, owner(s), value, role)
  const floor = Math.max(p.contract!.salary, acceptableSalary(s, pr, p, { staying: true }))
  if (limit < floor) return { deals: [], none: 'He wants more than your GM thinks he is worth to you.' }
  const salary = applySalaryLimits(s, negotiatedSalary(s, owner(s), floor, limit, null))
  return { deals: [{ kind: 'extend', playerId, salary, years, net: ((limit - salary) * years) / pr.average }], none: null }
}

/**
 * Upgrades at a position (§7): free agents who would sign now at firm terms, and trades for
 * players elsewhere, who would start ahead of his weakest starter there.
 */
export function exploreUpgrades(s: GameState, position: Position): RequestResult {
  const ctx = tradeCtx(s)
  const at = today(s)
  const book = openBook(s, owner(s), Infinity, ctx.appraisals.get(owner(s)) ?? new Map())
  const mine = book.depth.get(position) ?? []
  const starters = startersFor(s)[position]
  const bar = mine.length >= starters ? mine[starters - 1]! : -Infinity
  const free = s.players.filter((p) => !p.teamId && p.position === position && isAvailable(p, at) && valueOf(s, book, p) > bar + 1)
  const deals: Deal[] = freeAgentTerms(s, owner(s), free).map((x) => ({
    kind: 'sign', playerId: x.p.id, salary: x.salary, years: x.years, role: x.role,
    net: (annualWorth(s, ctx.pr, owner(s), valueOf(s, book, x.p), 0) - x.salary) / ctx.pr.average,
  }))
  if (tradesOpen(s)) {
    const elsewhere = s.players
      .filter((p) => p.teamId && p.teamId !== owner(s) && p.position === position && isAvailable(p, at) && coversYear(p.contract, s.clock.leagueYear))
      .filter((p) => valueOf(s, book, p) > bar + 1)
      .sort((a, b) => valueOf(s, book, b) - valueOf(s, book, a))
      .slice(0, 8)
    for (const p of elsewhere) {
      const pkg = bestPackage(s, ctx, owner(s), p.teamId!, [p.id])
      if (pkg) deals.push({ kind: 'trade', trade: pkg.trade, net: pkg.netA })
    }
  }
  deals.sort((a, b) => b.net - a.net)
  return { deals: deals.slice(0, TRADES.maxResults), none: deals.length ? null : 'Your GM found no one who would start for you there and is available on workable terms.' }
}

/**
 * Accept one of a request's deals at the terms shown. A trade still has to be one the other
 * franchise wants; a free agent still has to be available.
 */
export function acceptDeal(s: GameState, deal: Deal): { state: GameState; ok: boolean } {
  const year = s.clock.leagueYear
  if (deal.kind === 'trade') {
    const t = deal.trade
    const partner = t.a.teamId === owner(s) ? t.b : t.a
    const mine = t.a.teamId === owner(s) ? t.a : t.b
    if (!tradesOpen(s) || !tradeValid(s, t)) return { state: s, ok: false }
    const ctx = tradeCtx(s)
    if (tradeNet(s, ctx, partner.teamId, partner, mine) < TRADES.minimumGain) return { state: s, ok: false }
    return { state: executeTrade(s, t), ok: true }
  }
  const p = s.players.find((x) => x.id === deal.playerId)
  if (deal.kind === 'sign') {
    if (!p || p.teamId) return { state: s, ok: false }
    return { state: signPlayer(s, p.id, owner(s), { salary: deal.salary, years: deal.years }), ok: true }
  }
  if (!p || p.teamId !== owner(s) || !coversYear(p.contract, year)) return { state: s, ok: false }
  const contract = { salary: deal.salary, startYear: year, endYear: year + deal.years - 1, guarantee: guaranteeRule(s) }
  return { state: { ...s, players: s.players.map((x) => (x.id === p.id ? { ...x, contract } : x)) }, ok: true }
}
