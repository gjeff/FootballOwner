import { TRADES } from '@/data/acquisition'
import type { PickRef, TradeProposal, TradeSide } from '@/types/acquisition'
import type { GameState, PendingDecision, Phase } from '@/types/game'
import type { NewsItem } from '@/types/events'
import type { Player, Position } from '@/types/people'
import { phaseKey } from '../events/engine'
import { isAvailable, today } from '../league/availability'
import { deepen, refreshExternalGm, startersFor, pruneViews, viewFor } from '../scouting/perception'
import { keyedRng } from '../staff/staff'
import { ageThresholds } from '../talent/thresholds'
import { weeksIn } from '../calendar/plan'
import { acquisitionFor, committedPayroll, coversYear, positionsOf, regularTemplate, releaseTotal, salaryCap, seasonPayLeft, withMove } from './contracts'
import { certaintyOf, marginalWorth, openBook, pricing, relativeOf, roleOf, valueOf, type Pricing, type TeamBook } from './pricing'
import { pickPoints, picksOf, samePick, transferPicks } from './picks'
import { isProspect } from './draft'
import { positionLabel } from '../league/positions'
import { addDays } from '../calendar/dates'

// Trades (Player Acquisition §7). Each GM judges a trade on his own perceptions: the surplus
// value of the players (what they're worth to his franchise in their new roles, less what their
// contracts cost, over the years left) and draft picks on the chart, in one currency (average
// salaries). AI trades need a clear gain for both sides; every trade involving the owner's
// franchise needs his approval. The acquiring franchise takes the whole contract as it is.

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

// ---- Valuation ----

/** Appraisals reused while nothing changes (one search, one window). */
export interface TradeCtx {
  pr: Pricing
  appraisals: Map<string, Map<string, number>>
  books: Map<string, TeamBook>
  /** Draft class size this year (for this year's picks), if a Draft is to come. */
  prospects?: number
  /** Players the owner is shopping around: every other club looks at them properly before it answers. */
  shopped?: string[]
}

export function tradeCtx(s: GameState, shopped: string[] = []): TradeCtx {
  const prospects = s.players.filter((p) => isProspect(s, p)).length
  return { pr: pricing(s), appraisals: new Map(), books: new Map(), prospects: prospects || undefined, shopped }
}

export function bookOf(s: GameState, ctx: TradeCtx, teamId: string): TeamBook {
  const hit = ctx.books.get(teamId)
  if (hit) return hit
  const values = ctx.appraisals.get(teamId) ?? new Map<string, number>()
  ctx.appraisals.set(teamId, values)
  const book = openBook(s, teamId, Infinity, values)
  for (const id of ctx.shopped ?? []) lookHarder(s, book, id)
  ctx.books.set(teamId, book)
  return book
}

/** Offered a player, a club sends its scouts for a proper look (Jeff, Dec 28). Nothing is saved; the same club always sees the same. */
function lookHarder(s: GameState, book: TeamBook, playerId: string) {
  const p = s.players.find((x) => x.id === playerId)
  if (!p || p.teamId === book.teamId) return
  const v = viewFor(s, book.views, book.teamId, p)
  let scout = v.scout!
  for (let i = 0; i < TRADES.shopping.looks; i++) scout = deepen(s, book.teamId, p, scout)
  book.views[p.id] = refreshExternalGm(s, book.teamId, p, { ...v, scout })
  book.values.delete(p.id)
}

/** What talent above the league's standard is worth in a trade beyond the contract, in average salaries (TRADES.star). */
function talentWorth(s: GameState, ctx: TradeCtx, p: Player, value: number, role: 0 | 1 | 2, displaced: number | null): number {
  const S = TRADES.star
  const above = relativeOf(ctx.pr, value) - S.above
  if (role !== 0 || above <= 0) return 0
  const upgrade = displaced === null ? 1 : clamp((value - displaced) / S.fullUpgrade, 0, 1)
  const later = (p.contract?.endYear ?? 0) - s.clock.leagueYear
  const term = later >= 2 ? 1 : S.lastYear + ((1 - S.lastYear) * Math.max(0, later)) / 2
  const past = Math.max(0, s.clock.leagueYear - p.birthYear - ageThresholds(s, p.position).decline)
  return S.scale * above * (ctx.pr.ctx.positionScale[p.position] ?? 1) * upgrade * term * (1 - TRADES.declinePerYear) ** past
}

/**
 * What a player under contract is worth to a franchise, in average salaries: each remaining
 * contract year, his annual worth in the role he'd fill (declining past his Decline Age) less
 * his salary, discounted for later years, never worse than what releasing him would cost; plus
 * what his talent is worth beyond it. `value` overrides the decider's opinion of him.
 */
export function playerWorth(s: GameState, ctx: TradeCtx, teamId: string, p: Player, depth: number[], value = tradeValueOf(s, ctx, bookOf(s, ctx, teamId), p)): number {
  const { worth, role, displaced } = marginalWorth(s, ctx.pr, teamId, p.position, depth, value)
  const year = s.clock.leagueYear
  const c = p.contract
  if (!c || !coversYear(c, year)) return 0
  const future = ((s.franchises.find((f) => f.id === teamId)?.settings.winNowVsFuture ?? 50) - 50) / 50
  const discount = clamp(TRADES.futureDiscount - TRADES.futureDiscountRange * future, 0, 0.5)
  const decline = ageThresholds(s, p.position).decline
  let total = 0
  for (let y = year; y <= c.endYear; y++) {
    const past = Math.max(0, y - p.birthYear - decline)
    const share = y === year ? seasonPayLeft(s) : 1
    total += (worth * (1 - TRADES.declinePerYear) ** past - c.salary) * share * (1 - discount) ** (y - year)
  }
  return Math.max(total, -releaseTotal(s, p)) / ctx.pr.average + talentWorth(s, ctx, p, value, role, displaced)
}

/**
 * What a GM will pay for: his perceived value of a player, but for a player from elsewhere a
 * rating above the league standard only counts as far as he trusts it. With little certainty the
 * value is pulled toward the standard, so a GM doesn't fall for a player he barely knows.
 */
export function tradeValueOf(s: GameState, ctx: TradeCtx, book: TeamBook, p: Player): number {
  const value = valueOf(s, book, p)
  const reference = ctx.pr.ctx.reference
  // A club that has just had a proper look at a player on offer believes what it saw.
  if (p.teamId === book.teamId || value <= reference || ctx.shopped?.includes(p.id)) return value
  const trust = TRADES.certaintyFloor + (1 - TRADES.certaintyFloor) * (certaintyOf(s, book, p) / 100)
  return reference + (value - reference) * trust
}

const playersOf = (s: GameState, ids: string[]) => ids.map((id) => s.players.find((p) => p.id === id)!).filter(Boolean)

/** A franchise's net gain from a trade, in average salaries: what it receives less what it sends. */
export function tradeNet(s: GameState, ctx: TradeCtx, teamId: string, give: TradeSide, get: TradeSide): number {
  const book = bookOf(s, ctx, teamId)
  const out = playersOf(s, give.players)
  const inc = playersOf(s, get.players)
  const depthWithout = (pos: Position, without: Player[]) => {
    const list = [...(book.depth.get(pos) ?? [])]
    for (const p of without) {
      const i = list.indexOf(valueOf(s, book, p))
      if (i >= 0) list.splice(i, 1)
    }
    return list
  }
  let net = 0
  for (const p of out) net -= playerWorth(s, ctx, teamId, p, depthWithout(p.position, [p]))
  // Each incoming player takes his role on the roster left after the trade, the earlier arrivals included.
  const added = new Map<Position, number[]>()
  for (const p of inc) {
    const depth = [...depthWithout(p.position, out), ...(added.get(p.position) ?? [])]
    net += playerWorth(s, ctx, teamId, p, depth)
    added.set(p.position, [...(added.get(p.position) ?? []), valueOf(s, book, p)])
  }
  const points = (picks: PickRef[]) => picks.reduce((t, p) => t + pickPoints(s, teamId, p, ctx.prospects), 0)
  net += (points(get.picks) - points(give.picks)) / TRADES.pointsPerAverageSalary
  return net
}

/** Whether a trade can be made now: everything still where it was, picks tradable, no one over the cap. */
export function tradeValid(s: GameState, t: TradeProposal): boolean {
  for (const [side, other] of [[t.a, t.b], [t.b, t.a]] as const) {
    for (const id of side.players) if (s.players.find((p) => p.id === id)?.teamId !== side.teamId) return false
    const own = picksOf(s, side.teamId)
    for (const p of side.picks) if (!own.some((x) => samePick(x, p))) return false
    const cap = salaryCap(s)
    if (cap < Infinity) {
      const salary = (ids: string[]) => playersOf(s, ids).reduce((sum, p) => sum + (p.contract?.salary ?? 0), 0)
      if (committedPayroll(s, side.teamId) - salary(side.players) + salary(other.players) > cap) return false
    }
  }
  return t.a.teamId !== t.b.teamId && (t.a.players.length + t.a.picks.length > 0) && (t.b.players.length + t.b.picks.length > 0)
}

// ---- Execution ----

function newsItem(s: GameState, t: TradeProposal): NewsItem {
  const name = (id: string) => s.franchises.find((f) => f.id === id)?.name ?? id
  const what = (side: TradeSide) => [
    ...playersOf(s, side.players).map((p) => `${p.firstName} ${p.lastName} (${positionLabel(s, p.position)})`),
    ...side.picks.map((p) => `a ${p.year} round ${p.round} pick`),
  ].join(', ')
  return {
    id: `news-trade-${s.clock.date}-${t.a.teamId}-${t.b.teamId}-${acquisitionFor(s).trades.length}`,
    headline: `${name(t.a.teamId)} sends ${what(t.a)} to ${name(t.b.teamId)} for ${what(t.b)}`,
    description: `${name(t.a.teamId)} send ${what(t.a)} to ${name(t.b.teamId)} for ${what(t.b)}.`,
    category: 'league',
    kind: 'TRADE',
    teamId: t.b.teamId === s.userFranchiseId ? t.b.teamId : t.a.teamId,
    year: s.clock.leagueYear,
    phase: s.clock.phase as Phase,
    date: s.clock.date,
    display: [t.a.teamId, t.b.teamId].includes(s.userFranchiseId) ? 'breaking' : 'normal',
    presentedIn: phaseKey(s.clock.leagueYear, s.clock.phase),
    relevance: 60,
    expires: addDays(s.clock.date, TRADES.newsDays),
  }
}

/**
 * Whether a trade makes the news (Jeff, Dec 14): always for the owner's club; between other
 * clubs only when one of the players is among the best at his position, as the receiving club
 * sees him.
 */
function newsworthy(s: GameState, t: TradeProposal): boolean {
  if ([t.a.teamId, t.b.teamId].includes(s.userFranchiseId)) return true
  const ctx = tradeCtx(s)
  for (const [side, to] of [[t.a, t.b.teamId], [t.b, t.a.teamId]] as const) {
    const book = bookOf(s, ctx, to)
    for (const p of playersOf(s, side.players)) {
      const peers = s.players.filter((x) => x.teamId && x.position === p.position)
      const mine = valueOf(s, book, p)
      const better = peers.filter((x) => valueOf(s, book, x) > mine).length
      if (better < Math.max(1, Math.round(peers.length * TRADES.newsTopShare))) return true
    }
  }
  return false
}

/** Make the trade: players move with their contracts unchanged, picks change hands, news. */
export function executeTrade(s: GameState, t: TradeProposal): GameState {
  if (!tradeValid(s, t)) return s
  const to = new Map<string, string>([...t.a.players.map((id) => [id, t.b.teamId] as const), ...t.b.players.map((id) => [id, t.a.teamId] as const)])
  const players = s.players.map((p) => (to.has(p.id) ? withMove(s, { ...p, teamId: to.get(p.id)! }, { how: 'trade', from: p.teamId! }) : p))
  let next: GameState = { ...s, players }
  // The new franchise's staff form their own views of the arrivals.
  const views = { ...next.scouting.views }
  for (const [id, teamId] of to) {
    const p = players.find((x) => x.id === id)!
    views[teamId] = { ...views[teamId], [id]: viewFor(next, { ...views[teamId] }, teamId, p, true) }
  }
  next = { ...next, scouting: { ...next.scouting, views: pruneViews(next, views) } }
  next = transferPicks(transferPicks(next, t.a.picks, t.b.teamId), t.b.picks, t.a.teamId)
  const a = acquisitionFor(next)
  next = { ...next, acquisition: { ...a, trades: [...a.trades, { ...t, year: s.clock.leagueYear, date: s.clock.date }] } }
  return newsworthy(s, t) ? { ...next, events: { ...next.events, news: [newsItem(s, t), ...next.events.news] } } : next
}

// ---- Building packages ----

/** Players a franchise can spare: not a starter in its own eyes, best (to the other side) first. */
function spares(s: GameState, ctx: TradeCtx, teamId: string, forTeam: string, limit = 5): Player[] {
  const book = bookOf(s, ctx, teamId)
  const other = bookOf(s, ctx, forTeam)
  const at = today(s)
  return s.players
    .filter((p) => p.teamId === teamId && isAvailable(p, at) && coversYear(p.contract, s.clock.leagueYear))
    .filter((p) => roleOf(s, p.position, (book.depth.get(p.position) ?? []).filter((v) => v !== valueOf(s, book, p)), valueOf(s, book, p)) > 0)
    .sort((a, b) => valueOf(s, other, b) - valueOf(s, other, a))
    .slice(0, limit)
}

export interface Package {
  trade: TradeProposal
  /** Net gains in average salaries: the side named `a` and `b`. */
  netA: number
  netB: number
}

/**
 * The buyer's cheapest acceptable way to get `wanted` from the seller (§7 trade process): with
 * draft picks, a spare player, or both. The seller must gain at least TRADES.minimumGain; the
 * buyer keeps the deal that leaves it best off. With `buyerMustGain`, the buyer needs the same
 * gain (AI and GM-initiated trades); an owner request just reports the buyer's view.
 */
export function bestPackage(s: GameState, ctx: TradeCtx, buyer: string, seller: string, wanted: string[], opts: { buyerMustGain?: boolean; sellerMustGain?: boolean } = {}): Package | null {
  const get: TradeSide = { teamId: seller, players: wanted, picks: [] }
  const picks = picksOf(s, buyer)
    .map((p) => ({ p, pts: pickPoints(s, buyer, p, ctx.prospects) }))
    .filter((x) => x.pts > 0)
    .sort((x, y) => x.pts - y.pts)
    .slice(0, 12)
    .map((x) => x.p)
  const players = spares(s, ctx, buyer, seller, 4).map((p) => p.id)
  const offers: TradeSide[] = []
  for (const pick of picks) offers.push({ teamId: buyer, players: [], picks: [pick] })
  for (let i = 0; i < picks.length; i++) for (let j = i + 1; j < Math.min(picks.length, i + 5); j++) offers.push({ teamId: buyer, players: [], picks: [picks[i]!, picks[j]!] })
  for (const id of players) {
    offers.push({ teamId: buyer, players: [id], picks: [] })
    for (const pick of picks.slice(0, 6)) offers.push({ teamId: buyer, players: [id], picks: [pick] })
  }
  const need = TRADES.minimumGain
  let best: Package | null = null
  for (const give of offers) {
    const trade = { a: give, b: get }
    const netB = tradeNet(s, ctx, seller, get, give)
    if ((opts.sellerMustGain ?? true) && netB < need) continue
    const netA = tradeNet(s, ctx, buyer, give, get)
    if (opts.buyerMustGain && netA < need) continue
    if (!tradeValid(s, trade)) continue
    if (!best || netA > best.netA) best = { trade, netA, netB }
  }
  return best
}

/** The players at a position a franchise would have without him, by its own values. */
export function depthWithout(s: GameState, ctx: TradeCtx, teamId: string, p: Player): number[] {
  const book = bookOf(s, ctx, teamId)
  const list = [...(book.depth.get(p.position) ?? [])]
  const i = list.indexOf(valueOf(s, book, p))
  if (i >= 0) list.splice(i, 1)
  return list
}

/**
 * What another club would really give for a player the owner is shopping (Jeff, Dec 28): the most
 * it would part with and still come out ahead, in picks, players it can spare or the man he would
 * replace. Null when it doesn't want him.
 */
export function bestBid(s: GameState, ctx: TradeCtx, buyer: string, playerId: string): Package | null {
  const p = s.players.find((x) => x.id === playerId)
  if (!p?.teamId) return null
  const seller = p.teamId
  const get: TradeSide = { teamId: seller, players: [playerId], picks: [] }
  const book = bookOf(s, ctx, buyer)
  const sellers = bookOf(s, ctx, seller)
  // Of all the clubs he is shown to, the one that overrates him most would pay the most. So a club
  // wonders why he is for sale, and why the seller wants the man it asks for (Jeff, Dec 31).
  const heard = (x: Player, up: boolean) => {
    const own = valueOf(s, book, x)
    const gap = valueOf(s, sellers, x) - own
    return own + TRADES.asking.listens * (up ? Math.max(0, gap) : Math.min(0, gap))
  }
  const rethink = (x: Player, depth: number[], up: boolean) => playerWorth(s, ctx, buyer, x, depth, heard(x, up)) - playerWorth(s, ctx, buyer, x, depth, valueOf(s, book, x))
  const doubt = Math.min(0, rethink(p, book.depth.get(p.position) ?? [], false))
  const worth = tradeNet(s, ctx, buyer, { teamId: buyer, players: [], picks: [] }, get) + doubt
  const keeps = Math.max(TRADES.minimumGain, worth * TRADES.shopping.buyerKeeps)
  if (worth < keeps) return null
  const picks = picksOf(s, buyer)
    .map((x) => ({ x, pts: pickPoints(s, buyer, x, ctx.prospects) }))
    .filter((x) => x.pts > 0 && x.pts / TRADES.pointsPerAverageSalary <= worth)
    .sort((a, b) => b.pts - a.pts)
    .slice(0, TRADES.shopping.picks)
    .map((x) => x.x)
  // Anyone it can spare, and its own men at his position: he takes one's job.
  const at = today(s)
  const same = s.players
    .filter((x) => x.teamId === buyer && x.position === p.position && isAvailable(x, at) && coversYear(x.contract, s.clock.leagueYear))
    .sort((a, b) => valueOf(s, book, b) - valueOf(s, book, a))
    .slice(0, 2)
  const players = [...new Set([...spares(s, ctx, buyer, seller, 4), ...same].map((x) => x.id))]
  const pickSets: PickRef[][] = [[], ...picks.map((x) => [x])]
  for (let i = 0; i < picks.length; i++) for (let j = i + 1; j < picks.length; j++) pickSets.push([picks[i]!, picks[j]!])
  const playerSets: string[][] = [[], ...players.map((x) => [x])]
  // With no picks to trade, two players may have to do.
  if (!picks.length) for (let i = 0; i < players.length; i++) for (let j = i + 1; j < players.length; j++) playerSets.push([players[i]!, players[j]!])
  const dearer = new Map(players.map((id) => {
    const x = s.players.find((y) => y.id === id)!
    return [id, Math.max(0, rethink(x, depthWithout(s, ctx, buyer, x), true))]
  }))
  let best: Package | null = null
  for (const ids of playerSets) {
    const second = doubt - ids.reduce((t, id) => t + dearer.get(id)!, 0)
    for (const set of pickSets) {
      if (!ids.length && !set.length) continue
      const give: TradeSide = { teamId: buyer, players: ids, picks: set }
      const netA = tradeNet(s, ctx, buyer, give, get) + second
      if (netA < keeps) continue
      const netB = tradeNet(s, ctx, seller, get, give)
      if (best && netB <= best.netB) continue
      const trade = { a: give, b: get }
      if (tradeValid(s, trade)) best = { trade, netA, netB }
    }
  }
  return best
}

// ---- Needs ----

/**
 * A franchise's weakest starting spot (its own view): the position, that starter's value and how
 * far it sits below the typical starter at the same position elsewhere, all through its own eyes
 * (Jeff, Dec 18: it compared every position with the average of all of them, so the punter was
 * always weakest). Values carry the franchise's positional and Team Philosophy weights, so a
 * position it cares little about shows a smaller gap.
 */
function weakestStart(s: GameState, ctx: TradeCtx, teamId: string): { position: Position; value: number; gap: number } | null {
  const book = bookOf(s, ctx, teamId)
  const starters = startersFor(s)
  const at = today(s)
  // Every other franchise's players by position, valued by this one.
  const elsewhere = new Map<string, Map<Position, number[]>>()
  for (const p of s.players) {
    if (!p.teamId || p.teamId === teamId || !isAvailable(p, at)) continue
    const byPos = elsewhere.get(p.teamId) ?? new Map<Position, number[]>()
    elsewhere.set(p.teamId, byPos)
    const list = byPos.get(p.position) ?? []
    list.push(tradeValueOf(s, ctx, book, p))
    byPos.set(p.position, list)
  }
  let worst: { position: Position; value: number; gap: number } | null = null
  for (const [pos] of positionsOf(regularTemplate(s))) {
    const n = starters[pos]
    const list = book.depth.get(pos) ?? []
    const value = list[Math.max(0, Math.min(list.length, n) - 1)] ?? 0
    const lasts = [...elsewhere.values()].map((byPos) => (byPos.get(pos) ?? []).sort((a, b) => b - a)[n - 1]).filter((v): v is number => v !== undefined).sort((a, b) => a - b)
    if (!lasts.length) continue
    const gap = lasts[Math.floor(lasts.length / 2)]! - value
    if (!worst || gap > worst.gap) worst = { position: pos, value, gap }
  }
  return worst
}

/** Players elsewhere who would start for this franchise at the position, best first. */
function targets(s: GameState, ctx: TradeCtx, teamId: string, position: Position, above: number, limit = 4): Player[] {
  const book = bookOf(s, ctx, teamId)
  const at = today(s)
  return s.players
    .filter((p) => p.teamId && p.teamId !== teamId && p.position === position && isAvailable(p, at) && coversYear(p.contract, s.clock.leagueYear))
    .filter((p) => !declined(s).includes(p.id) || p.teamId !== s.userFranchiseId)
    .filter((p) => tradeValueOf(s, ctx, book, p) > above + 1)
    .sort((a, b) => tradeValueOf(s, ctx, book, b) - tradeValueOf(s, ctx, book, a))
    .slice(0, limit)
}

/** Players in trades the owner turned down this League Year: not offered to him again (Jeff, Dec 14). */
const declined = (s: GameState) => acquisitionFor(s).declinedTrades ?? []

// ---- Windows ----

const POSTSEASON: Phase[] = ['Playoffs', 'Championship', 'EndOfLeagueYear']

/** Trades are allowed now: not in the postseason, not past the (provisional) in-season deadline. */
export function tradesOpen(s: GameState): boolean {
  if (POSTSEASON.includes(s.clock.phase)) return false
  if (s.clock.phase !== 'RegularSeason' || !s.yearPlan) return true
  const weeks = weeksIn(s.yearPlan, 'RegularSeason').length
  const played = s.season?.year === s.clock.leagueYear ? s.season.paidWeeks : 0
  return played < weeks * TRADES.deadlineShare
}

const TRADE_KIND = 'tradeOffer'
const ownerTradeOpen = (s: GameState) => s.decisions.some((d) => d.kind === TRADE_KIND)

function raiseTradeDecision(s: GameState, key: string, source: 'incoming' | 'gm', trades: TradeProposal[], suggested: number | null): GameState {
  const a = acquisitionFor(s)
  const id = `trade-${s.clock.leagueYear}-${key}`
  const decision: PendingDecision = {
    id, kind: TRADE_KIND, mandatory: false, createdOn: today(s),
    refs: { franchiseId: s.userFranchiseId, source, suggested: suggested === null ? '' : String(suggested) },
  }
  return { ...s, decisions: [...s.decisions, decision], acquisition: { ...a, tradeOffers: { ...a.tradeOffers, [id]: trades } } }
}

/** Offers that can no longer be made lapse (§7: offers must be executable). */
export function dropStaleTradeOffers(s: GameState): GameState {
  const a = acquisitionFor(s)
  const stale = s.decisions.filter((d) => d.kind === TRADE_KIND && (!tradesOpen(s) || !(a.tradeOffers[d.id] ?? []).some((t) => tradeValid(s, t))))
  if (!stale.length) return s
  const gone = new Set(stale.map((d) => d.id))
  const tradeOffers = Object.fromEntries(Object.entries(a.tradeOffers).filter(([id]) => !gone.has(id)))
  return { ...s, decisions: s.decisions.filter((d) => !gone.has(d.id)), acquisition: { ...a, tradeOffers } }
}

/**
 * A trade window (§7): AI franchises with a real need look for a player another franchise can
 * spare (or would rather not pay), building the cheapest package both sides gain from. A few
 * trades at most, so rosters don't churn. Offers to the owner's franchise, and his GM's own
 * proposal for a major need, come to him as one optional decision. Runs once per window.
 */
export function tradeWindow(s: GameState, key: string): GameState {
  s = dropStaleTradeOffers(s)
  const a0 = acquisitionFor(s)
  if (!tradesOpen(s) || a0.windows.includes(key)) return s
  s = { ...s, acquisition: { ...a0, windows: [...a0.windows, key] } }
  const owner = s.userFranchiseId
  const limit = Math.max(1, Math.floor(s.franchises.length / TRADES.teamsPerTrade))
  let made = 0
  let ctx = tradeCtx(s)
  // Players in the offer waiting on the owner stay put for the rest of the window, or the offer
  // would lapse before he saw it.
  const held = new Set<string>()
  const order = [...s.franchises].map((f) => ({ f, k: keyedRng(f.id, 'trade', key, String(s.clock.leagueYear)).next() })).sort((x, y) => x.k - y.k).map((x) => x.f.id)
  for (const buyer of order) {
    if (made >= limit) break
    if (buyer === owner) continue
    const need = weakestStart(s, ctx, buyer)
    if (!need || need.gap < TRADES.majorNeedGap / 2) continue
    for (const p of targets(s, ctx, buyer, need.position, need.value)) {
      const seller = p.teamId!
      if (held.has(p.id)) continue
      const pkg = bestPackage(s, ctx, buyer, seller, [p.id], { buyerMustGain: true })
      if (!pkg) continue
      if ([...pkg.trade.a.players, ...pkg.trade.b.players].some((id) => held.has(id))) continue
      if (seller === owner) {
        // An incoming offer: the owner decides (outside the acquisition allowances). Not every
        // window brings one (Jeff, Dec 14: they came too often).
        if (ownerTradeOpen(s) || keyedRng(buyer, 'offer', key, String(s.clock.leagueYear)).next() >= TRADES.incomingChance) continue
        const mine = tradeNet(s, ctx, owner, pkg.trade.b, pkg.trade.a)
        s = raiseTradeDecision(s, `${key}-in`, 'incoming', [pkg.trade], mine >= TRADES.minimumGain ? 0 : null)
        for (const id of [...pkg.trade.a.players, ...pkg.trade.b.players]) held.add(id)
        break
      }
      s = executeTrade(s, pkg.trade)
      ctx = tradeCtx(s)
      made++
      break
    }
  }
  // The owner's GM brings him trades for a major need (never executed without approval).
  if (!ownerTradeOpen(s)) {
    const need = weakestStart(s, ctx, owner)
    if (need && need.gap >= TRADES.majorNeedGap) {
      const found = targets(s, ctx, owner, need.position, need.value, 6)
        .filter((p) => !declined(s).includes(p.id))
        .map((p) => bestPackage(s, ctx, owner, p.teamId!, [p.id], { buyerMustGain: true }))
        .filter((x): x is Package => !!x)
        .sort((x, y) => y.netA - x.netA)
        .slice(0, 3)
      if (found.length) s = raiseTradeDecision(s, `${key}-gm`, 'gm', found.map((x) => x.trade), 0)
    }
  }
  return s
}

/** The owner's answer to a trade decision: one of its trades (by index), or none. */
export function resolveTrade(s: GameState, decisionId: string, index: number | null): GameState {
  const a = acquisitionFor(s)
  const trades = a.tradeOffers[decisionId] ?? []
  const { [decisionId]: _gone, ...tradeOffers } = a.tradeOffers
  let next: GameState = { ...s, decisions: s.decisions.filter((d) => d.id !== decisionId), acquisition: { ...a, tradeOffers } }
  const t = index === null ? null : trades[index]
  if (t && tradeValid(next, t)) next = executeTrade(next, t)
  if (index === null && trades.length) {
    // Turned down: the players he'd have given up or brought in aren't offered again this year.
    const ids = trades.flatMap((x) => [...x.a.players, ...x.b.players])
    const an = acquisitionFor(next)
    next = { ...next, acquisition: { ...an, declinedTrades: [...new Set([...(an.declinedTrades ?? []), ...ids])] } }
  }
  return next
}

/** In-season windows: every few Game Weeks up to the deadline. */
export function inSeasonTrades(s: GameState): GameState {
  if (s.clock.phase !== 'RegularSeason') return s
  const played = s.season?.year === s.clock.leagueYear ? s.season.paidWeeks : 0
  if (played === 0 || played % TRADES.inSeasonEvery) return dropStaleTradeOffers(s)
  return tradeWindow(s, `week-${played}`)
}

export const TRADE_DECISION = TRADE_KIND
