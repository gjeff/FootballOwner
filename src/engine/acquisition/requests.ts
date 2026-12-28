import { TRADES } from '@/data/acquisition'
import type { TradeProposal } from '@/types/acquisition'
import type { GameState } from '@/types/game'
import type { Player, Position } from '@/types/people'
import type { Evaluator } from '@/types/scouting'
import { isAvailable, today } from '../league/availability'
import { evaluatorsOf, organizationalValue, startersFor, viewFor } from '../scouting/perception'
import { keyedRng } from '../staff/staff'
import { ageThresholds } from '../talent/thresholds'
import { formatSalary } from '@/utils/format'
import { applySalaryLimits, committedPayroll, contractYears, coversYear, guaranteeRule, maxContractYears, salaryCap, signPlayer } from './contracts'
import { freeAgentTerms } from './market'
import { acceptableSalary, certaintyOf, marginalWorth, negotiatedSalary, openBook, pricing, relativeOf, roleOf, valueOf, withoutValue } from './pricing'
import { bestBid, bestPackage, depthWithout, executeTrade, playerWorth, tradeCtx, tradeNet, tradesOpen, tradeValid, type TradeCtx } from './trades'

// The owner's requests (Player Acquisition §7): Explore Trade Offers and Explore Contract
// Extension from a player's card, Explore Positional Upgrades from the Roster. Results come back
// at once, a report of nothing worthwhile included, and nothing happens unless he accepts. They
// are worked out from the game as it stands, so asking again with nothing changed gives the same
// answer. Independent of Personnel Involvement.

export type Deal =
  | { kind: 'trade'; trade: TradeProposal; /** The owner's GM's view of his gain, in average salaries. */ net: number; /** What his staff think of it, for a player he shopped around. */ voices?: Voice[] }
  | { kind: 'sign'; playerId: string; salary: number; years: number; role: number; net: number }
  | { kind: 'extend'; playerId: string; salary: number; years: number; net: number; /** Why his GM wouldn't, when he wouldn't. */ doubts?: string[] }

/** One of the owner's evaluators on an offer (Jeff, Dec 28). */
export interface Voice {
  who: Evaluator
  text: string
  tone: 'no' | 'doubt' | 'ok' | 'yes'
}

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
  const ctx = tradeCtx(s, [playerId])
  const deals: Deal[] = []
  for (const f of s.franchises) {
    if (f.id === owner(s)) continue
    // The other franchise makes the best offer it would be happy with; the owner's staff say what they think.
    const bid = bestBid(s, ctx, f.id, playerId)
    if (bid) deals.push({ kind: 'trade', trade: bid.trade, net: bid.netB, voices: voicesOn(s, ctx, p, bid.netB) })
  }
  deals.sort((a, b) => b.net - a.net)
  return { deals: deals.slice(0, TRADES.maxResults), none: deals.length ? null : `Your GM called every club. None of them would give up anything worthwhile for ${p.lastName} right now.` }
}

const SAYS: Record<Voice['tone'], string[]> = {
  no: ["NO! Don't do it!", 'Absolutely not. You never trade a player like this.', 'Are you serious? Hang up the phone!', 'Over my dead body. We build around him.'],
  doubt: ["That's not enough for him.", "I'd ask for more.", "We'd miss him more than this helps us."],
  ok: ['It looks about fair.', 'I could live with it.', "I wouldn't argue either way."],
  yes: ['Take it before they change their minds.', "That's a good return. I'd do it.", 'We come out ahead on this one.'],
}

/**
 * Coach, GM and scouts on an offer for one of the owner's players: what comes back (as his GM
 * values it) against what he is worth in each one's own eyes. `net` is the GM's own answer.
 */
function voicesOn(s: GameState, ctx: TradeCtx, p: Player, net: number): Voice[] {
  const team = owner(s)
  const depth = depthWithout(s, ctx, team, p)
  const comesBack = net + playerWorth(s, ctx, team, p, depth)
  const v = viewFor(s, { ...s.scouting.views[team] }, team, p, true)
  return (['coach', 'gm', 'scout'] as Evaluator[]).filter((e) => evaluatorsOf(s, team).includes(e) && v[e]).map((who) => {
    const value = organizationalValue(s, team, p, v, who)
    const worth = playerWorth(s, ctx, team, p, depth, value)
    const gain = comesBack - worth
    const star = roleOf(s, p.position, depth, value) === 0 && relativeOf(ctx.pr, value) >= TRADES.starStanding
    const tone = gain >= TRADES.minimumGain ? 'yes' : gain >= -Math.max(TRADES.minimumGain, 0.1 * worth) ? 'ok' : star ? 'no' : 'doubt'
    return { who, tone, text: keyedRng(p.id, 'offer', who, tone).pick(SAYS[tone]) }
  })
}

/**
 * Extension terms (§7): new contracts from this season, each longer than the one he has, at the
 * salary he asks to stay (never a pay cut). The owner decides (Jeff, Dec 28): every length the
 * league allows is offered, with his GM's doubts beside it, up to where his GM would go and beyond.
 */
export function exploreExtension(s: GameState, playerId: string): RequestResult {
  const p = s.players.find((x) => x.id === playerId)
  const year = s.clock.leagueYear
  if (!p || p.teamId !== owner(s) || !coversYear(p.contract, year)) return { deals: [], none: 'He has no current contract with you.' }
  const left = p.contract!.endYear - year + 1
  const most = maxContractYears(s)
  if (left >= most) return { deals: [], none: `He is already signed for ${left} season${left === 1 ? '' : 's'}, as long as anyone in the league signs for.` }
  const pr = pricing(s)
  const book = openBook(s, owner(s), Infinity)
  const value = valueOf(s, book, p)
  const depth = withoutValue(book, p.position, value)
  const certainty = certaintyOf(s, book, p)
  const gmYears = contractYears(s, owner(s), p, relativeOf(pr, value), certainty)
  const { worth: limit, role } = marginalWorth(s, pr, owner(s), p.position, depth, value)
  const floor = Math.max(p.contract!.salary, acceptableSalary(s, pr, p, { staying: true }))
  // More than his GM would pay: his asking price as it stands.
  const salary = applySalaryLimits(s, limit > floor ? negotiatedSalary(s, owner(s), floor, limit, null) : floor)
  const room = salaryCap(s) - committedPayroll(s, owner(s)) + p.contract!.salary
  if (salary > room) return { deals: [], none: `He wants ${formatSalary(salary)} a year. Under the salary cap you have room for ${formatSalary(Math.max(0, room))}.` }
  const age = year - p.birthYear
  const decline = ageThresholds(s, p.position).decline
  const deals: Deal[] = []
  for (let years = left + 1; years <= most; years++) {
    const doubts: string[] = []
    if (salary > limit * 1.02) doubts.push(`GM's price: ${formatSalary(limit)}/yr${role === 0 ? '' : ' as a backup'}`)
    if (years > gmYears) {
      // The first reason that applies: his age by the end, a player not worth tying up money in, or not knowing him well enough.
      if (age + years - 1 > decline) doubts.push(`He'd be ${age + years - 1} by the end (most fade after ${Math.floor(decline)})`)
      else if (relativeOf(pr, value) < 1) doubts.push('GM: not good enough for a long deal')
      else doubts.push(`GM would stop at ${gmYears} yr${gmYears === 1 ? '' : 's'}${certainty < 60 ? ': not sure of him yet' : ''}`)
    }
    deals.push({ kind: 'extend', playerId, salary, years, net: doubts.length ? -1 : ((limit - salary) * years) / pr.average, doubts })
  }
  return { deals, none: null }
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
    net: (marginalWorth(s, ctx.pr, owner(s), position, mine, valueOf(s, book, x.p)).worth - x.salary) / ctx.pr.average,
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
    // The other club has looked at the owner's players as closely as when it made the offer.
    const ctx = tradeCtx(s, mine.players)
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
