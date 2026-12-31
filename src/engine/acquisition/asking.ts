import { TRADES } from '@/data/acquisition'
import type { PickRef, TradeProposal, TradeSide } from '@/types/acquisition'
import type { GameState } from '@/types/game'
import type { Player } from '@/types/people'
import { isAvailable, today } from '../league/availability'
import { interpolate } from '../util/interpolate'
import { ageThresholds } from '../talent/thresholds'
import { coversYear } from './contracts'
import { pickPoints, picksOf } from './picks'
import { relativeOf, roleOf, valueOf } from './pricing'
import { bookOf, depthWithout, playerWorth, tradeCtx, tradeNet, tradeValid, type TradeCtx } from './trades'

// Asking another club for one of its players (Jeff, Dec 30). In many games seven spare parts buy
// anyone; here the club knows that whoever gets the best player usually wins the trade. It wants
// more than a good player is worth (TRADES.asking), counts each further piece for less, and for a
// star needs something good at the head of the list. Enough of an overpayment still gets a yes.

const A = TRADES.asking

export interface Asking {
  /** What he is worth to his club, and what it wants for him, in average salaries. */
  worth: number
  price: number
  /** Price over worth, for the owner to hear. */
  premium: number
  /** The least the best piece must be worth; 0 for an ordinary player. */
  anchor: number
}

/** What a player is worth to a club in these talks: his worth under his contract, and for a starter never less than his talent alone. */
function talentPrice(s: GameState, ctx: TradeCtx, club: string, p: Player, depth: number[], value: number): number {
  const year = s.clock.leagueYear
  const past = Math.max(0, year - p.birthYear - ageThresholds(s, p.position).decline)
  const floor = roleOf(s, p.position, depth, value) === 0
    ? A.floor * Math.max(0, relativeOf(ctx.pr, value) - 1) * (ctx.pr.ctx.positionScale[p.position] ?? 1) * ((p.contract?.endYear ?? 0) > year ? 1 : A.lastYear) * (1 - TRADES.declinePerYear) ** past
    : 0
  return floor > 0 ? Math.max(floor, playerWorth(s, ctx, club, p, depth, value)) : playerWorth(s, ctx, club, p, depth, value)
}

/** What his club wants for a player. */
export function asksFor(s: GameState, ctx: TradeCtx, p: Player, asking: string): Asking {
  const club = p.teamId!
  const own = valueOf(s, bookOf(s, ctx, club), p)
  const value = own + A.listens * Math.max(0, valueOf(s, bookOf(s, ctx, asking), p) - own)
  const depth = depthWithout(s, ctx, club, p)
  const starts = roleOf(s, p.position, depth, value) === 0
  const relative = relativeOf(ctx.pr, value)
  const worth = talentPrice(s, ctx, club, p, depth, value)
  const premium = starts ? interpolate(A.premium, relative) : 1
  return { worth: Math.max(0, worth), premium, price: Math.max(0, worth) * premium + TRADES.minimumGain, anchor: starts && relative >= A.star ? worth * A.anchor : 0 }
}

/** Each thing offered, as the club sees it once its own man is gone, best first. */
function pieces(s: GameState, ctx: TradeCtx, p: Player, ask: Asking, give: TradeSide): number[] {
  const club = p.teamId!
  const book = bookOf(s, ctx, club)
  const star = ask.anchor > 0
  // Nobody offers a good man for nothing: what his own club thinks of him counts too.
  const theirs = bookOf(s, ctx, give.teamId)
  const seen = (x: Player) => { const v = valueOf(s, book, x); return v - A.listens * Math.max(0, v - valueOf(s, theirs, x)) }
  const added: Player[] = []
  const arriving = give.players.map((id) => s.players.find((x) => x.id === id)!).sort((a, b) => seen(b) - seen(a))
  const worths = arriving.map((x) => {
    const depth = [...(x.position === p.position ? depthWithout(s, ctx, club, p) : (book.depth.get(x.position) ?? [])), ...added.filter((y) => y.position === x.position).map(seen)]
    added.push(x)
    const worth = talentPrice(s, ctx, club, x, depth, seen(x))
    return star && worth > 0 && relativeOf(ctx.pr, seen(x)) < A.ordinary ? worth * A.filler : worth
  })
  return [...worths, ...give.picks.map((x) => pickPoints(s, club, x, ctx.prospects) / TRADES.pointsPerAverageSalary)].sort((a, b) => b - a)
}

/** What an offer comes to in the club's eyes. A contract it would rather not have counts against it in full. */
const total = (list: number[]) => list.reduce((t, v, i) => t + (v > 0 ? v * (A.weights[i] ?? 0) : v), 0)

/** Whether his club says yes. */
export function takes(s: GameState, ctx: TradeCtx, p: Player, ask: Asking, give: TradeSide): boolean {
  const list = pieces(s, ctx, p, ask, give)
  return list.length > 0 && list[0]! >= ask.anchor && total(list) >= ask.price
}

interface Asset { player?: Player; pick?: PickRef; /** To his club. */ worth: number; /** To the owner, by his GM. */ cost: number }

export interface Offer { trade: TradeProposal; net: number; ctx: TradeCtx }

/** Offers the club would take for him, the least painful first; and how near the best the owner could do comes to its price. */
export function offersFor(s: GameState, team: string, p: Player, limit: number = TRADES.maxResults): { offers: Offer[]; best: { share: number; premium: number } } {
  const at = today(s)
  const mine = s.players.filter((x) => x.teamId === team && isAvailable(x, at) && coversYear(x.contract, s.clock.leagueYear))
  // The club has a proper look at anyone it is offered (as when he shops a player around).
  const ctx = tradeCtx(s, mine.map((x) => x.id))
  const ask = asksFor(s, ctx, p, team)
  const side = (list: Asset[]): TradeSide => ({ teamId: team, players: list.flatMap((x) => (x.player ? [x.player.id] : [])), picks: list.flatMap((x) => (x.pick ? [x.pick] : [])) })
  const none: TradeSide = { teamId: team, players: [], picks: [] }
  const alone = (x: { players?: string[]; picks?: PickRef[] }) => pieces(s, ctx, p, ask, { ...none, ...x })[0]!
  const men: Asset[] = mine
    .map((player) => ({ player, worth: alone({ players: [player.id] }), cost: playerWorth(s, ctx, team, player, depthWithout(s, ctx, team, player)) }))
    .filter((x) => x.worth > 0.05).sort((a, b) => b.worth - a.worth).slice(0, A.players)
  const picks: Asset[] = picksOf(s, team)
    .map((pick) => ({ pick, worth: alone({ picks: [pick] }), cost: pickPoints(s, team, pick, ctx.prospects) / TRADES.pointsPerAverageSalary }))
    .filter((x) => x.worth > 0.05).sort((a, b) => b.worth - a.worth).slice(0, A.picks)
  const all = [...men, ...picks].sort((a, b) => b.worth - a.worth)
  const most = A.weights.length
  const ok = (list: Asset[]) => takes(s, ctx, p, ask, side(list))
  const share = all.length ? Math.min(all[0]!.worth < ask.anchor ? 0.59 : 1, total(pieces(s, ctx, p, ask, side(all.slice(0, most)))) / ask.price) : 0
  const best = { share, premium: ask.premium }

  // Different ways to fill out an offer around one of his better pieces: whatever costs him least,
  // draft picks first, players first, or as few pieces as will do.
  const bargain = (x: Asset) => x.worth / Math.max(0.1, x.cost)
  const ways: ((a: Asset, b: Asset) => number)[] = [
    (a, b) => bargain(b) - bargain(a),
    (a, b) => Number(!!b.pick) - Number(!!a.pick) || b.worth - a.worth,
    (a, b) => Number(!!b.player) - Number(!!a.player) || b.worth - a.worth,
    (a, b) => b.worth - a.worth,
  ]
  const found = new Map<string, Offer>()
  const heads = all.filter((x) => x.worth >= ask.anchor)
  // A cheap player needs no star at the head of the list: start from the smaller pieces too.
  const small = heads.filter((x) => x.worth >= ask.price * 0.4).slice(-3)
  for (const head of new Set([...heads.slice(0, A.anchors), ...small])) {
    for (const way of ways) {
      let list = [head]
      for (const x of [...all].sort(way)) {
        if (ok(list) || list.length >= most) break
        if (x !== head) list.push(x)
      }
      if (!ok(list)) continue
      // Nothing in it that isn't needed, the owner's dearest first.
      for (const x of [...list].sort((a, b) => b.cost - a.cost)) {
        const less = list.filter((y) => y !== x)
        if (less.length && ok(less)) list = less
      }
      const give = side(list)
      const key = JSON.stringify([[...give.players].sort(), give.picks.map((x) => `${x.year}-${x.round}-${x.original}${x.extra ? '-x' : ''}`).sort()])
      if (found.has(key)) continue
      const trade: TradeProposal = { a: give, b: { teamId: p.teamId!, players: [p.id], picks: [] } }
      if (tradeValid(s, trade)) found.set(key, { trade, ctx, net: tradeNet(s, ctx, team, trade.a, trade.b) })
    }
  }
  return { offers: [...found.values()].sort((a, b) => b.net - a.net).slice(0, limit), best }
}
