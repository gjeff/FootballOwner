import { DRAFT, FOUNDING_PICKS, IMPORTANCE, MARKET_ROUNDS, VALUATION } from '@/data/acquisition'
import { isProspect, picksHeld, resolveDraftPick, runDraft } from './draft'
import type { AcquisitionOption, AcquisitionState } from '@/types/acquisition'
import type { GameState, PendingDecision } from '@/types/game'
import type { Player, Position } from '@/types/people'
import { INVOLVEMENT_LIMITS } from '../league/difficulty'
import { isAvailable, today } from '../league/availability'
import { deciderOf, perceptionOf } from '../scouting/perception'
import { ageThresholds } from '../talent/thresholds'
import { optionRule } from '../rules/rules'
import {
  acquisitionFor, applySalaryLimits, contractYears, coversYear, FREE_AGENCY_SERVICE, guaranteeRule, ownerSettingsKey, positionsOf, signPlayer, targetTemplate,
} from './contracts'
import {
  acceptableSalary, addToBook, displacedStarter, haveAt, inFoundingMarket, marginalUse, maxOffer, negotiatedSalary, offerAppeal, openBook, payrollTargets, pricing, relativeOf, room, selfWorth,
  certaintyOf, valueOf, viewOf, withoutValue, type Pricing, type TeamBook,
} from './pricing'

// Free Agency (Player Acquisition §5, §9): retention of expiring contracts, then simultaneous
// market rounds in which every franchise, the owner's included, competes on the same terms.
// Rounds aren't tied to calendar weeks (Jeff, Dec 13): the whole market runs inside the phase,
// pausing only when the owner has an important choice. His choices are firm terms already
// negotiated against the competing offers; the players on them are held while he decides.

const KIND = 'personnelAcquisition'

/** Who may sign an expiring player besides his own franchise (FREE_AGENCY, Rules catalog). */
type Rights = 'free' | 'match' | 'reserve'
function rightsOf(s: GameState, p: Player): Rights {
  const rule = optionRule(s, 'FREE_AGENCY', 'Unrestricted')
  if (rule === 'Reserve') return 'reserve'
  if (rule === 'Limited') return 'match'
  if (rule === 'Service-Based') return p.seasons >= FREE_AGENCY_SERVICE(s) ? 'free' : 'match'
  return 'free'
}

const ownerLimit = (s: GameState) => INVOLVEMENT_LIMITS[s.options.personnelInvolvement?.freeAgency ?? 'standard']
const openAcquisitionDecisions = (s: GameState) => s.decisions.filter((d) => d.kind === KIND || d.kind === 'importantRelease')
/** Players on the owner's open decisions: no one else can sign them meanwhile (§5). */
export function heldPlayers(s: GameState): Set<string> {
  const a = acquisitionFor(s)
  return new Set(openAcquisitionDecisions(s).flatMap((d) => (a.offers[d.id] ?? []).map((o) => o.playerId)))
}

const expiring = (s: GameState) => s.players.filter((p) => p.teamId && !coversYear(p.contract, s.clock.leagueYear))
const withAcq = (s: GameState, a: AcquisitionState): GameState => ({ ...s, acquisition: a })

/** Positions where a franchise is still short of its target, with how many it wants. */
function needs(s: GameState, book: TeamBook): Map<Position, number> {
  const out = new Map<Position, number>()
  for (const [pos, n] of positionsOf(targetTemplate(s))) if (n > haveAt(book, pos)) out.set(pos, n - haveAt(book, pos))
  return out
}

// ---- The owner's decisions ----

/** Whether this signing is the owner's to weigh in on (§8: impact, money, popularity). */
function isImportant(pr: Pricing, p: Player, role: number, salary: number): boolean {
  return role === 0 && (salary >= IMPORTANCE.salaryShare * pr.average || p.position === 'QB' || p.fame >= IMPORTANCE.fame)
}

/** The GM's short pros and cons for one alternative (§4). */
function assess(s: GameState, pr: Pricing, book: TeamBook, p: Player, o: { role: number; salary: number; years: number; limit: number }) {
  const v = viewOf(s, book, p)
  const perc = perceptionOf(v, deciderOf(s, book.teamId))
  const age = s.clock.leagueYear - p.birthYear
  const th = ageThresholds(s, p.position)
  const pros: string[] = []
  const cons: string[] = []
  // "Would start" only for a real gain: a small upgrade on his starter says so (Jeff, Dec 18).
  const displaced = o.role === 0 ? displacedStarter(s, p.position, withoutValue(book, p.position, valueOf(s, book, p)), valueOf(s, book, p)) : null
  if (o.role === 0 && displaced !== null && valueOf(s, book, p) - displaced < VALUATION.smallUpgrade) cons.push('Small upgrade on your starter')
  else if (o.role === 0) pros.push(displaced === null ? 'Would start' : 'Would start (an upgrade)')
  else cons.push(o.role === 1 ? 'Backup role' : 'Depth only')
  if (perc.certainty >= 65) pros.push('Well known to us')
  if (perc.certainty < 40) cons.push('Uncertain evaluation')
  if (age < th.peak) pros.push('Still improving')
  if (age >= th.decline) cons.push('Past his prime')
  if (v.durability < 45) cons.push('Durability concerns')
  if (perc.character < 40) cons.push('Character concerns')
  if (o.salary <= 0.85 * o.limit) pros.push('Good value')
  if (o.salary >= IMPORTANCE.salaryShare * pr.average) cons.push(`Costs ${(o.salary / pr.average).toFixed(1)}× the average salary`)
  if (o.years > 1) pros.push(`${o.years}-year deal`)
  if (p.fame >= IMPORTANCE.fame) pros.push('Popular with fans')
  return { pros, cons }
}

function raiseDecision(s: GameState, id: string, options: AcquisitionOption[], refs: PendingDecision['refs']): GameState {
  const a = acquisitionFor(s)
  const decision: PendingDecision = { id, kind: KIND, mandatory: true, createdOn: today(s), refs: { franchiseId: s.userFranchiseId, settingsKey: ownerSettingsKey(s), ...refs } }
  return withAcq({ ...s, decisions: [...s.decisions, decision] }, { ...a, offers: { ...a.offers, [id]: options } })
}

// ---- Bidding ----

interface Bid {
  teamId: string
  limit: number
  appeal: number
  role: 0 | 1 | 2
  value: number
}

interface Round {
  pr: Pricing
  books: Map<string, TeamBook>
  /** Free agents still unsigned at the start of the round, by position. */
  pool: Map<Position, Player[]>
  held: Set<string>
  /** Franchises that wait for the others to sign someone (a brand-new league signs in turns, §9). */
  waiting: Set<string>
  /** Signed during this round (the pool lists are a snapshot). */
  taken: Set<string>
  rounds: number
}

/** Comparable alternatives a franchise sees at the position: other free agents within VALUATION.comparable. */
function alternatives(s: GameState, r: Round, book: TeamBook, p: Player, value: number): number {
  let n = 0
  for (const q of r.pool.get(p.position) ?? []) {
    if (q.id === p.id || r.taken.has(q.id) || r.held.has(q.id)) continue
    if (Math.abs(valueOf(s, book, q) - value) <= VALUATION.comparable) n++
    if (n >= 2) break
  }
  return n
}

/** Every franchise's offer for one player, sealed and simultaneous (§5). */
function bidsFor(s: GameState, r: Round, p: Player, floor: number, opts: { excludeOwner?: boolean; force?: string } = {}): Bid[] {
  const a = acquisitionFor(s)
  const bids: Bid[] = []
  for (const book of r.books.values()) {
    if (r.waiting.has(book.teamId)) continue
    if (p.reservedBy && p.reservedBy !== book.teamId) continue
    if (opts.excludeOwner && book.teamId === s.userFranchiseId) continue
    if (book.teamId === s.userFranchiseId && a.passed.includes(p.id)) continue
    const forced = opts.force === book.teamId
    if (!forced && !needs(s, book).has(p.position)) continue
    const value = valueOf(s, book, p)
    const { max, role } = maxOffer(s, r.pr, book, p, alternatives(s, r, book, p, value))
    // An owner request (§7) looks past the payroll target: his GM reports the firm price.
    const limit = forced ? max : Math.min(max, room(s, r.pr, book, p.position))
    if (limit >= floor && limit > 0) bids.push({ teamId: book.teamId, limit, appeal: offerAppeal(s, p, book.teamId, role === 0), role, value })
  }
  return bids
}

/** Where he signs and for how much: the best offer to him; the next-best sets the price (§5). */
function outcome(s: GameState, p: Player, floor: number, bids: Bid[]) {
  if (!bids.length) return null
  const ranked = [...bids].sort((x, y) => y.limit * y.appeal - x.limit * x.appeal)
  const win = ranked[0]!
  const next = ranked[1]
  const competing = next ? (next.limit * next.appeal) / win.appeal : null
  const salary = applySalaryLimits(s, negotiatedSalary(s, win.teamId, floor, win.limit, competing))
  return { win, salary }
}

/** Sign at the winning terms, honoring a right to match (Limited / Service-Based). */
function close(s: GameState, r: Round, p: Player, win: Bid, salary: number): GameState {
  const a = acquisitionFor(s)
  let teamId = win.teamId
  let bid = win
  const matcher = a.matchRights[p.id]
  if (matcher && matcher !== teamId) {
    const book = r.books.get(matcher)
    if (book && needs(s, book).has(p.position)) {
      const value = valueOf(s, book, p)
      const { max, role } = maxOffer(s, r.pr, book, p, 1)
      if (Math.min(max, room(s, r.pr, book, p.position)) >= salary) {
        teamId = matcher
        bid = { teamId, limit: max, appeal: 1, role, value }
      }
    }
  }
  const book = r.books.get(teamId)!
  const years = contractYears(s, teamId, p, relativeOf(r.pr, bid.value), certaintyOf(s, book, p))
  r.taken.add(p.id)
  const next = signPlayer(s, p.id, teamId, { salary, years })
  // On the roster he is valued as his new staff see him, as a book opened afresh would (Jeff,
  // Dec 18: the same market gave different terms when resumed from a save).
  const signed = next.players.find((x) => x.id === p.id)!
  const own = next.scouting.views[teamId]?.[p.id]
  if (own) book.views[p.id] = own
  addToBook(book, p.position, valueOf(next, book, signed), salary)
  return next
}

// ---- Retention (§5) ----

/** Expiring contracts are settled before the open market: renewed, held under reserve, or let go. */
function retain(s: GameState, delegated: boolean): { state: GameState; paused: boolean } {
  const pr = pricing(s)
  const owner = s.userFranchiseId
  for (let guard = 0; guard < 10_000; guard++) {
    const p = expiring(s)[0]
    if (!p) break
    const teamId = p.teamId!
    const book = openBook(s, teamId, acquisitionFor(s).targets[teamId] ?? Infinity)
    const value = valueOf(s, book, p)
    const depth = withoutValue(book, p.position, value)
    const { max, role } = maxOffer(s, pr, book, p, 1, depth)
    const limit = Math.min(max, room(s, pr, book, p.position) + (p.contract?.salary ?? 0))
    const floor = acceptableSalary(s, pr, p, { staying: true })
    const wants = role <= 1 && limit > 0
    const salary = applySalaryLimits(s, negotiatedSalary(s, teamId, floor, Math.max(limit, floor), null))
    const years = contractYears(s, teamId, p, relativeOf(pr, value), certaintyOf(s, book, p))
    const a = acquisitionFor(s)
    // The owner weighs in on important renewals, within the Free Agency allowance (§8).
    if (teamId === owner && !delegated && wants && !a.passed.includes(p.id) && a.used.freeAgency < ownerLimit(s) && isImportant(pr, p, role, salary)) {
      const { pros, cons } = assess(s, pr, book, p, { role, salary, years, limit })
      if (limit < floor) cons.push('Asking more than we budgeted')
      const option: AcquisitionOption = { playerId: p.id, kind: 'resign', salary, years, guarantee: guaranteeRule(s), pros, cons }
      const id = `acq-${s.clock.leagueYear}-resign-${p.id}`
      return { state: raiseDecision(s, id, [option], { playerId: p.id, ...(limit >= floor ? { suggestedId: p.id } : {}) }), paused: true }
    }
    s = settleExpiring(s, p.id, wants && limit >= floor ? { salary, years } : null, wants)
  }
  return { state: withAcq(s, { ...acquisitionFor(s), retained: true }), paused: false }
}

/**
 * One expiring player: renewed at `terms`, or not. Not renewed, he goes to the market, unless
 * the rules let his franchise hold him (Reserve: he sits out, rights held) or match (Limited).
 */
export function settleExpiring(s: GameState, playerId: string, terms: { salary: number; years: number } | null, wanted: boolean): GameState {
  const p = s.players.find((x) => x.id === playerId)
  if (!p?.teamId) return s
  if (terms) return signPlayer(s, playerId, p.teamId, terms)
  const rights = rightsOf(s, p)
  const teamId = p.teamId
  const a = acquisitionFor(s)
  const players = s.players.map((x) => (x.id === playerId ? { ...x, teamId: null, contract: null, ...(wanted && rights === 'reserve' ? { reservedBy: teamId } : { reservedBy: undefined }) } : x))
  const matchRights = wanted && rights === 'match' ? { ...a.matchRights, [playerId]: teamId } : a.matchRights
  return withAcq({ ...s, players }, { ...a, matchRights })
}

// ---- Market rounds ----

/** Appraisals kept across the rounds of one market run, by franchise. */
type Appraisals = Map<string, Map<string, number>>

function startRound(s: GameState, appraisals: Appraisals): Round {
  const a = acquisitionFor(s)
  const at = today(s)
  const held = heldPlayers(s)
  const pool = new Map<Position, Player[]>()
  for (const p of s.players) {
    // Draft prospects wait for the Draft (§5-§6).
    if (p.teamId || !isAvailable(p, at) || held.has(p.id) || isProspect(s, p)) continue
    const list = pool.get(p.position) ?? []
    list.push(p)
    pool.set(p.position, list)
  }
  // Resuming the round the owner's choice paused: the same prices it started with.
  const pr = a.roundPricing && a.roundPricing.round === a.round ? a.roundPricing : pricing(s)
  const books = new Map(s.franchises.map((f) => {
    const values = appraisals.get(f.id) ?? new Map<string, number>()
    appraisals.set(f.id, values)
    const book = openBook(s, f.id, a.targets[f.id] ?? Infinity, values)
    // Anticipating the Draft: money kept back for the selections it holds, no slots reserved.
    const held = picksHeld(s, f.id) * pr.average
    book.reserve = held * DRAFT.reservePerPick
    // Signing a whole first roster would otherwise leave no cap room for the players it drafts.
    // Kept out of the cap only: a thrifty owner's own payroll target may be too small to bear it.
    if (inFoundingMarket(s)) book.cap -= held * DRAFT.foundingCapRoomPerPick
    return [f.id, book] as const
  }))
  return { pr, books, pool, held, waiting: new Set(inFoundingMarket(s) ? a.founding?.turn : []), taken: new Set(), rounds: a.round }
}

/**
 * The owner's alternatives (§4, §9): free agents at positions he still needs whom his franchise
 * would actually sign at negotiated terms after the competing offers, best value first, at most
 * two per position. Never invented; fewer when fewer are viable.
 *
 * Building a brand-new league's rosters he has one signing a turn (`founding`). His alternatives
 * are his GM's best fits for the roster that he could sign this turn, by what each adds (Jeff,
 * Dec 18). They used to be the next players in the market's own order, which ignores position
 * (a top punter came up beside the stars); expected values (perception.ts) now keep his staff's
 * biggest mistakes from topping the list, which is why the market order was used.
 */
function ownerAlternatives(s: GameState, r: Round, first: Player, count: number, important: boolean, founding = false): { options: AcquisitionOption[]; suggested: string } {
  const book = r.books.get(s.userFranchiseId)!
  const wanted = needs(s, book)
  const a = acquisitionFor(s)
  const eligible = (p: Player) =>
    !r.taken.has(p.id) && !r.held.has(p.id) && !a.passed.includes(p.id) && (!p.reservedBy || p.reservedBy === s.userFranchiseId)
  const adds = (p: Player) => marginalUse(s, p.position, book.depth.get(p.position) ?? [], valueOf(s, book, p))
  const candidates = founding
    ? [...wanted.keys()].flatMap((pos) => r.pool.get(pos) ?? []).filter(eligible).sort((x, y) => adds(y) - adds(x)).slice(0, 40)
    : [...wanted.keys()].flatMap((pos) => r.pool.get(pos) ?? []).filter(eligible).sort((x, y) => valueOf(s, book, y) - valueOf(s, book, x)).slice(0, 16)
  // An important signing is the market's next player: he is always one of the choices. A founding
  // turn has no such player; the market only stopped because it is his turn.
  if (!founding && !candidates.includes(first)) candidates.unshift(first)
  // A founding turn still always has a choice: the player the market reached, as a last resort.
  if (founding && !candidates.includes(first)) candidates.push(first)
  const viable: { p: Player; salary: number; years: number; limit: number; role: number; score: number }[] = []
  for (const p of candidates) {
    if (founding && viable.length >= count) break
    const floor = acceptableSalary(s, r.pr, p, { rounds: r.rounds })
    const result = outcome(s, p, floor, bidsFor(s, r, p, floor))
    if (!result || result.win.teamId !== s.userFranchiseId) continue
    const { win, salary } = result
    // Alternatives to an important signing are other starters, at any position he needs.
    if (important && p !== first && win.role !== 0) continue
    const years = contractYears(s, s.userFranchiseId, p, relativeOf(r.pr, win.value), certaintyOf(s, book, p))
    // The GM's preference: what he adds to this roster (not his value alone) for the money (Jeff, Dec 18).
    const score = marginalUse(s, p.position, book.depth.get(p.position) ?? [], win.value) * (win.limit / Math.max(1, salary)) ** 0.5
    if (founding && viable.filter((v) => v.p.position === p.position).length >= 2) continue
    viable.push({ p, salary, years, limit: win.limit, role: win.role, score })
  }
  // A first roster needs starters before anyone's backup, however good.
  viable.sort((x, y) => (founding ? Math.min(1, x.role) - Math.min(1, y.role) : 0) || y.score - x.score)
  const perPosition = new Map<Position, number>()
  const chosen = viable.filter((v) => {
    const n = perPosition.get(v.p.position) ?? 0
    if (n >= 2) return false
    perPosition.set(v.p.position, n + 1)
    return true
  }).slice(0, count)
  const options = chosen.map((v): AcquisitionOption => ({
    playerId: v.p.id, kind: 'sign', salary: v.salary, years: v.years, guarantee: guaranteeRule(s),
    ...assess(s, r.pr, book, v.p, { role: v.role, salary: v.salary, years: v.years, limit: v.limit }),
  }))
  return { options, suggested: chosen[0]?.p.id ?? '' }
}

/**
 * One market round. Players move in order of what they believe they're worth, stars first. In a
 * brand-new league's first market a franchise that signs someone waits until every other has too,
 * or has nobody left it can sign, so no owner sweeps the stars (Jeff, Dec 17).
 */
function marketRound(s: GameState, delegated: boolean, appraisals: Appraisals): { state: GameState; paused: boolean; signed: number } {
  const r = startRound(s, appraisals)
  const owner = s.userFranchiseId
  const order = [...r.pool.values()].flat().map((p) => ({ p, worth: selfWorth(s, r.pr, p) })).sort((x, y) => y.worth - x.worth)
  const turns = inFoundingMarket(s)
  let signed = 0
  for (let i = 0, turnStart = 0, fresh = !r.waiting.size; ; i++) {
    if (i >= order.length) {
      // The turn is over. Nobody signed in a full one: the round is too.
      if (!turns || !order.length || (fresh && signed === turnStart)) break
      r.waiting.clear()
      i = 0
      turnStart = signed
      fresh = true
    }
    const p = s.players.find((x) => x.id === order[i]!.p.id)!
    if (p.teamId) continue
    const floor = acceptableSalary(s, r.pr, p, { rounds: r.rounds })
    const result = outcome(s, p, floor, bidsFor(s, r, p, floor))
    if (!result) continue
    const { win, salary } = result
    const a = acquisitionFor(s)
    if (win.teamId === owner && !delegated) {
      const founding = a.founding && !a.founding.done
      const important = !a.founding && a.used.freeAgency < ownerLimit(s) && isImportant(r.pr, p, win.role, salary)
      if (founding || important) {
        const count = founding ? FOUNDING_PICKS.options : IMPORTANCE.maxOptions
        const { options, suggested } = ownerAlternatives(s, r, p, count, !founding, !!founding)
        if (options.length >= (founding ? 1 : IMPORTANCE.minOptions)) {
          const pick = founding ? a.founding!.picks + 1 : a.used.freeAgency + 1
          const id = `acq-${s.clock.leagueYear}-${founding ? 'found' : 'fa'}-${pick}`
          const refs: PendingDecision['refs'] = { suggestedId: suggested, ...(founding ? { founding: String(pick), canSkip: pick > FOUNDING_PICKS.required ? 'yes' : 'no' } : {}) }
          if (turns) s = withAcq(s, { ...a, founding: { ...a.founding!, turn: [...r.waiting] } })
          s = withAcq(s, { ...acquisitionFor(s), roundPricing: { round: a.round, average: r.pr.average, ctx: r.pr.ctx } })
          return { state: raiseDecision(s, id, options, refs), paused: true, signed }
        }
      }
    }
    s = close(s, r, p, win, salary)
    signed++
    if (turns) {
      r.waiting.add(win.teamId)
      if (r.waiting.size === r.books.size) i = order.length // everyone has signed: next turn
    }
  }
  return { state: s, paused: false, signed }
}

/**
 * Run Free Agency until the owner has a choice to make or the market is done. Delegated runs
 * (the phase closing, or the owner choosing Auto-fill) never stop for him.
 */
export function runMarket(s: GameState, opts: { delegated?: boolean } = {}): GameState {
  if (s.clock.phase !== 'FreeAgency') return s
  if (s.decisions.some((d) => d.kind === KIND)) return s
  const delegated = !!opts.delegated
  if (!acquisitionFor(s).retained) {
    const r = retain(s, delegated)
    if (r.paused) return r.state
    s = r.state
  }
  const appraisals: Appraisals = new Map()
  for (let guard = 0; guard < MARKET_ROUNDS + 1; guard++) {
    const a = acquisitionFor(s)
    if (a.closed || a.round >= MARKET_ROUNDS) break
    const r = marketRound(s, delegated, appraisals)
    if (r.paused) return r.state
    const b = acquisitionFor(r.state)
    s = withAcq(r.state, { ...b, round: a.round + 1, founding: b.founding && { ...b.founding, turn: [] } })
  }
  const a = acquisitionFor(s)
  // A brand-new league's foundational picks are over once the market is (§9).
  return withAcq(s, { ...a, closed: true, founding: a.founding ? { ...a.founding, done: true } : null })
}

/** Free Agency opens: targets set, a brand-new league's founding picks prepared, the market run (§5, §9). */
export function openFreeAgency(s: GameState): GameState {
  const a = acquisitionFor(s)
  const founding = s.clock.leagueYear === s.league.foundedYear && s.franchises.some((f) => f.id === s.userFranchiseId) && !s.players.some((p) => p.teamId === s.userFranchiseId)
  const next = withAcq(s, { ...a, targets: payrollTargets(s, pricing(s)), founding: founding ? { picks: 0, done: false } : a.founding })
  return runMarket(next)
}

/** Free Agency ends: whatever is left runs without the owner (he had his chances to decide). */
export function closeFreeAgency(s: GameState): GameState {
  const open = new Set(s.decisions.filter((d) => d.kind === KIND).map((d) => d.id))
  const a = acquisitionFor(s)
  const offers = Object.fromEntries(Object.entries(a.offers).filter(([id]) => open.has(id)))
  return runMarket(withAcq({ ...s, decisions: s.decisions.filter((d) => d.kind !== KIND) }, { ...a, offers }), { delegated: true })
}

/**
 * The owner's choice on a Free Agency decision: one of its players, or none (null). Founding
 * picks count toward the foundation; the rest toward the Free Agency allowance. The market then
 * carries on until his next choice. Null on an optional founding pick means Fill out the Roster.
 */
export function resolveAcquisition(s: GameState, decisionId: string, playerId: string | null): GameState {
  const d = s.decisions.find((x) => x.id === decisionId)
  if (!d || d.kind !== KIND) return s
  if (typeof d.refs.draftPick === 'string') return resolveDraftPick(s, decisionId, playerId)
  const a = acquisitionFor(s)
  const options = a.offers[decisionId] ?? []
  const chosen = options.find((o) => o.playerId === playerId) ?? null
  const founding = typeof d.refs.founding === 'string'
  if (founding && !chosen && d.refs.canSkip !== 'yes') return s
  const { [decisionId]: _done, ...offers } = a.offers
  let next: GameState = withAcq({ ...s, decisions: s.decisions.filter((x) => x.id !== decisionId) }, { ...a, offers })

  const resign = options[0]?.kind === 'resign'
  if (resign) {
    const o = options[0]!
    next = settleExpiring(next, o.playerId, chosen ? { salary: o.salary, years: o.years } : null, false)
  } else if (chosen) {
    next = signPlayer(next, chosen.playerId, s.userFranchiseId, { salary: chosen.salary, years: chosen.years })
  }
  const b = acquisitionFor(next)
  const passed = chosen ? b.passed : [...b.passed, ...options.map((o) => o.playerId)]
  const foundingState = founding && b.founding
    // He keeps choosing until he asks his GM to fill out the roster (Jeff, Dec 13).
    ? { ...b.founding, picks: b.founding.picks + (chosen ? 1 : 0), done: !chosen, turn: [...(b.founding.turn ?? []), ...(chosen ? [s.userFranchiseId] : [])] }
    : b.founding
  next = withAcq(next, { ...b, passed: founding ? b.passed : passed, founding: foundingState, used: founding ? b.used : { ...b.used, freeAgency: b.used.freeAgency + 1 } })
  return runMarket(next)
}

/**
 * Build an open Free Agency or Draft choice again when the owner has changed his Team Settings (or
 * Player Compensation) since it was raised (Jeff, Dec 18): his players are released, and the
 * market or Draft runs on from the same point with his new priorities. Unchanged settings leave it
 * exactly as it was, so closing and reopening never rerolls the list. Renewals and cuts aren't rebuilt.
 */
export function refreshAcquisitionDecision(s: GameState, decisionId: string): GameState {
  const d = s.decisions.find((x) => x.id === decisionId)
  if (!d || d.kind !== KIND || d.refs.franchiseId !== s.userFranchiseId) return s
  if (typeof d.refs.settingsKey !== 'string' || d.refs.settingsKey === ownerSettingsKey(s)) return s
  const a = acquisitionFor(s)
  if (a.offers[decisionId]?.[0]?.kind === 'resign') return s
  const { [decisionId]: _old, ...offers } = a.offers
  const next: GameState = { ...s, decisions: s.decisions.filter((x) => x.id !== decisionId), acquisition: { ...a, offers } }
  return typeof d.refs.draftPick === 'string' ? runDraft(next) : runMarket(next)
}

/**
 * Routine signings later in the offseason (§5: no separate undrafted free agency): one delegated
 * market round at late-market prices, e.g. for undrafted prospects once the Draft is over.
 */
export function routineSignings(s: GameState): GameState {
  if (!acquisitionFor(s).closed) return s
  return marketRound(s, true, new Map()).state
}

/**
 * Firm terms on which these free agents would sign with a franchise now, after the competing
 * offers (§7 Explore Positional Upgrades). Players who'd sign elsewhere, or for more than it
 * would pay, are left out.
 */
export function freeAgentTerms(s: GameState, teamId: string, players: Player[]): { p: Player; salary: number; years: number; role: number; limit: number }[] {
  const r = startRound(s, new Map())
  const book = r.books.get(teamId)
  if (!book) return []
  const out: { p: Player; salary: number; years: number; role: number; limit: number }[] = []
  for (const p of players) {
    if (p.teamId || r.held.has(p.id) || isProspect(s, p)) continue
    const floor = acceptableSalary(s, r.pr, p, { rounds: r.rounds })
    const result = outcome(s, p, floor, bidsFor(s, r, p, floor, { force: teamId }))
    if (!result || result.win.teamId !== teamId) continue
    const years = contractYears(s, teamId, p, relativeOf(r.pr, result.win.value), certaintyOf(s, book, p))
    out.push({ p, salary: result.salary, years, role: result.win.role, limit: result.win.limit })
  }
  return out
}

export const ACQUISITION_DECISION = KIND