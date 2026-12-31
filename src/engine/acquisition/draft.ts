import { DRAFT, IMPORTANCE, TRADES, VALUATION } from '@/data/acquisition'
import { SCOUTING } from '@/data/scouting'
import type { AcquisitionOption, DraftSelection, DraftState, ExpansionState, PickRef } from '@/types/acquisition'
import type { Franchise, GameState, PendingDecision } from '@/types/game'
import type { Player, Position } from '@/types/people'
import { INVOLVEMENT_LIMITS } from '../league/difficulty'
import { isAvailable, today } from '../league/availability'
import { numberRule, optionRule } from '../rules/rules'
import { allocateScouting } from '../scouting/yearSteps'
import { pickOwner, pickPoints, picksOf, picksTradable, roundPicks, samePick, slotAt } from './picks'
import { executeTrade } from './trades'
import { teamNeeds } from './view'
import { pruneViews, viewFor } from '../scouting/perception'
import { isOnePlatoon } from '../league/positions'
import { keyedRng, sideOfPosition } from '../staff/staff'
import { ageThresholds } from '../talent/thresholds'
import { acquisitionFor, applySalaryLimits, contractYears, guaranteeRule, minimumSalary, ownerSettingsKey, positionsOf, signPlayer, targetTemplate } from './contracts'
import {
  acceptableSalary, addToBook, certaintyOf, haveAt, openBook, pricing, relativeOf, roleOf, rosterGain, valueOf, viewOf, type Pricing, type TeamBook,
} from './pricing'

// The Draft (Player Acquisition §6): a sequential draft under DRAFT_FORMAT and DRAFT_ROUNDS.
// Every selection carries acceptable, pre-negotiated terms, so choosing a prospect signs him:
// no holdouts. Each franchise reevaluates the prospects left at every selection using the same
// Organizational Value, risk, scarcity and Win Now/Future as everywhere else; there is no Best
// Player Available vs Need setting. Prospects not chosen join the free-agent pool at once.

const KIND = 'personnelAcquisition'
type Appraisals = Map<string, Map<string, number>>

/** Whether this League Year has a Draft (the phase isn't skipped). */
export const draftThisYear = (s: GameState) => !!s.yearPlan && s.yearPlan.leagueYear === s.clock.leagueYear && !s.yearPlan.phases.Draft.skipped

/**
 * A draft prospect: a member of this year's rookie class, never signed, while this year's Draft
 * is still to come or under way. Until then he can't sign in Free Agency.
 */
export function isProspect(s: GameState, p: Player): boolean {
  if (p.teamId || p.entryYear !== s.clock.leagueYear || p.lastContractYear !== null || p.contract) return false
  if (!draftThisYear(s)) return false
  const d = acquisitionFor(s).draft
  return !(d && d.year === s.clock.leagueYear && d.done)
}

// ---- Order ----

const expansionOf = (s: GameState) => { const x = acquisitionFor(s).expansion; return x?.year === s.clock.leagueYear ? x : undefined }

/** Last season's record, worst first; ties by point differential, then a fixed draw. */
function worstFirst(s: GameState, teams: Franchise[]): Franchise[] {
  const year = s.clock.leagueYear
  const key = (f: Franchise) => {
    const r = f.seasons.at(-1)
    const games = r ? r.wins + r.losses + r.ties : 0
    return { pct: games ? (r!.wins + r!.ties / 2) / games : 0.5, diff: r ? r.pointsFor - r.pointsAgainst : 0, draw: keyedRng(f.id, 'draft-tiebreak', String(year)).next() }
  }
  return [...teams].sort((a, b) => {
    const x = key(a)
    const y = key(b)
    return x.pct - y.pct || x.diff - y.diff || x.draw - y.draw
  })
}

/** New clubs pick where the league decided, whatever the format, taking turns to go first; their extra picks end the round (Jeff, Dec 31). */
function withNewClubs(round: string[], x: ExpansionState, r: number): string[] {
  const rest = round.filter((id) => !x.teamIds.includes(id))
  const turn = r % x.teamIds.length
  const fresh = [...x.teamIds.slice(turn), ...x.teamIds.slice(0, turn)]
  const at = x.rookies === 'first' ? 0 : x.rookies === 'middle' ? Math.ceil(rest.length / 2) : rest.length
  return [...rest.slice(0, at), ...fresh, ...rest.slice(at), ...(x.extraPicks ? fresh : [])]
}

/** The order of every selection (Rules catalog DRAFT_FORMAT): random orders are drawn once; snakes alternate. */
export function draftOrder(s: GameState, format: string, rounds: number): string[] {
  const year = s.clock.leagueYear
  const base = format.startsWith('Random')
    ? [...s.franchises].map((f) => ({ f, k: keyedRng(f.id, 'draft-order', String(year)).next() })).sort((a, b) => a.k - b.k).map((x) => x.f)
    : worstFirst(s, s.franchises)
  const snake = format.endsWith('Snake')
  const order: string[] = []
  const x = expansionOf(s)
  for (let r = 0; r < rounds; r++) {
    const round = snake && r % 2 === 1 ? [...base].reverse() : base
    order.push(...(x ? withNewClubs(round.map((f) => f.id), x, r) : round.map((f) => f.id)))
  }
  return order
}

// ---- Terms and choices ----

/**
 * A prospect's pre-negotiated terms with the franchise selecting him: what he accepts with no
 * competing offers (exclusive rights), never below the catalog's selection commitment.
 */
function rookieTerms(s: GameState, pr: Pricing, book: TeamBook, p: Player, value: number) {
  const min = minimumSalary(s)
  const commitment = min > 0 ? DRAFT.commitmentOfMinimum * min : DRAFT.commitmentOfAverage * pr.average
  const salary = applySalaryLimits(s, Math.max(acceptableSalary(s, pr, p), commitment))
  const years = contractYears(s, book.teamId, p, relativeOf(pr, value), certaintyOf(s, book, p))
  return { salary, years }
}

interface Candidate {
  p: Player
  value: number
  role: 0 | 1 | 2
  /** The position is still short of its offseason target. */
  needed: boolean
  score: number
}

/**
 * How the franchise ranks the prospects left (§6): what each would add to its roster
 * (rosterGain), less urgent when comparable prospects at his position should still be
 * there at its next selection. Positions it no longer needs count as deep reserve.
 */
function ranked(s: GameState, pr: Pricing, book: TeamBook, prospects: Player[], picksUntilNext: number): Candidate[] {
  const want = new Map(positionsOf(targetTemplate(s)).map(([pos, n]) => [pos, n - haveAt(book, pos)]))
  const byPosition = new Map<Position, number[]>()
  for (const p of prospects) {
    const list = byPosition.get(p.position) ?? []
    list.push(valueOf(s, book, p))
    byPosition.set(p.position, list)
  }
  return prospects
    .map((p) => {
      const value = valueOf(s, book, p)
      // His role against the players already there; a full position still takes a better player (offseason competition).
      const r = roleOf(s, p.position, book.depth.get(p.position) ?? [], value)
      const needed = (want.get(p.position) ?? 0) > 0
      const comparable = (byPosition.get(p.position) ?? []).filter((v) => v !== value && Math.abs(v - value) <= VALUATION.comparable).length
      // Roughly one comparable prospect is taken per selection before ours comes round again.
      const later = comparable > picksUntilNext / Math.max(1, byPosition.size) ? DRAFT.laterDiscount : 1
      const specialist = p.position === 'K' || p.position === 'P' ? DRAFT.specialist : 1
      // What he adds to this roster, not his value alone (Jeff, Dec 18 and 29).
      const score = rosterGain(s, pr, p.position, book.depth.get(p.position) ?? [], value) * later * specialist * (needed || r < 2 ? 1 : 0.5)
      return { p, value, role: r, needed, score }
    })
    .sort((a, b) => b.score - a.score)
}

/**
 * Both sides of the ball among the owner's choices, by his Team Philosophy (DRAFT.sideShare): the
 * best prospects of a side that is short replace the least useful of the other. His GM's choice
 * stays, and so does the one prospect at a position he needs.
 */
function balanceSides(s: GameState, teamId: string, shown: Candidate[], open: Candidate[], needs: Position[]) {
  const allocation = s.franchises.find((f) => f.id === teamId)?.settings.allocation
  if (isOnePlatoon(s) || !allocation) return
  const side = (c: Candidate) => sideOfPosition(c.p.position)
  const least = (x: 'offense' | 'defense') => Math.round(shown.length * (allocation[x] / 100) * DRAFT.sideShare)
  const count = (x: 'offense' | 'defense') => shown.filter((c) => side(c) === x).length
  const suggested = shown[0]
  for (const x of ['offense', 'defense'] as const) {
    const other = x === 'offense' ? 'defense' : 'offense'
    while (count(x) < least(x)) {
      const next = open.find((c) => side(c) === x && !shown.includes(c) && shown.filter((o) => o.p.position === c.p.position).length < 2)
      const spare = shown.filter((c) => c !== suggested && side(c) !== x && (side(c) === null || count(other) > least(other)))
      const onlyNeed = (c: Candidate) => needs.includes(c.p.position) && shown.filter((o) => needs.includes(o.p.position)).length === 1 && !needs.includes(next!.p.position)
      const out = next && spare.filter((c) => !onlyNeed(c)).sort((a, b) => a.score - b.score)[0]
      if (!next || !out) break
      shown.splice(shown.indexOf(out), 1, next)
    }
  }
}

const prospectsLeft = (s: GameState) => {
  const at = today(s)
  return s.players.filter((p) => isProspect(s, p) && isAvailable(p, at))
}

/** The franchise making selection `index`: whoever holds that pick now (picks can be traded). */
export function selectorAt(s: GameState, d: DraftState, index: number): string {
  return pickOwner(s, slotAt(s, d, index).pick)
}

/** The franchise's next selection after this one (for scarcity), or the end of the Draft. */
function picksUntilNext(s: GameState, d: DraftState, index: number): number {
  const teamId = selectorAt(s, d, index)
  for (let i = index + 1; i < d.order.length; i++) if (selectorAt(s, d, i) === teamId) return i - index
  return d.order.length - index
}

/** Whether the owner makes his own selections; with Draft involvement Delegated his GM makes them all. */
const ownerDrafts = (s: GameState) => INVOLVEMENT_LIMITS[s.options.personnelInvolvement?.draft ?? 'standard'] > 0

/** Pros and cons for a prospect alternative. */
function assessProspect(s: GameState, book: TeamBook, c: Candidate, terms: { salary: number; years: number }, average: number) {
  const v = viewOf(s, book, c.p)
  const certainty = certaintyOf(s, book, c.p)
  const age = s.clock.leagueYear - c.p.birthYear
  const pros: string[] = []
  const cons: string[] = []
  if (c.role === 0) pros.push('Would start')
  else cons.push(c.role === 1 ? 'Backup role' : 'Depth only')
  if (certainty >= 60) pros.push('Well scouted')
  if (certainty < 35) cons.push('Uncertain evaluation')
  if (age < ageThresholds(s, c.p.position).peak) pros.push('Room to develop')
  if (v.durability < 45) cons.push('Durability concerns')
  if (terms.salary >= IMPORTANCE.salaryShare * average) cons.push(`Costs ${(terms.salary / average).toFixed(1)}× the average salary`)
  if (terms.years > 1) pros.push(`${terms.years}-year deal`)
  return { pros, cons }
}

/** Record a selection (or a pass) and sign the prospect at his terms. */
function select(s: GameState, playerId: string | null, terms: { salary: number; years: number } | null): GameState {
  const a = acquisitionFor(s)
  const d = a.draft!
  const teamId = selectorAt(s, d, d.next)
  const { round, at } = slotAt(s, d, d.next)
  const selection: DraftSelection = { round, overall: d.next + 1, teamId, playerId }
  let next: GameState = { ...s, acquisition: { ...a, draft: { ...d, next: d.next + 1, selections: [...d.selections, selection] } } }
  if (playerId && terms) {
    next = signPlayer(next, playerId, teamId, terms, 'draft')
    const drafted = { year: s.clock.leagueYear, round, overall: selection.overall, teamId, pick: at + 1 }
    next = { ...next, players: next.players.map((p) => (p.id === playerId ? { ...p, drafted } : p)) }
  }
  return next
}

/**
 * Run the Draft from the current selection until the owner has a choice to make or it ends.
 * Delegated runs (the phase closing) never stop for him.
 */
export function runDraft(s: GameState, opts: { delegated?: boolean } = {}): GameState {
  if (s.clock.phase !== 'Draft' || s.decisions.some((x) => x.kind === KIND)) return s
  const appraisals: Appraisals = new Map()
  const books = new Map<string, TeamBook>()
  const pr = pricing(s)
  // One book per franchise for the run, kept current as it selects.
  const bookFor = (teamId: string) => {
    const open = books.get(teamId)
    if (open) return open
    const values = appraisals.get(teamId) ?? new Map<string, number>()
    appraisals.set(teamId, values)
    const b = openBook(s, teamId, Infinity, values)
    books.set(teamId, b)
    return b
  }
  for (let guard = 0; guard < 5000; guard++) {
    const a = acquisitionFor(s)
    const d = a.draft
    if (!d || d.done) return s
    if (d.next >= d.order.length) break
    const teamId = selectorAt(s, d, d.next)
    const prospects = prospectsLeft(s)
    if (!prospects.length) break
    const book = bookFor(teamId)
    const choices = ranked(s, pr, book, prospects, picksUntilNext(s, d, d.next))
    const best = choices[0]!
    const terms = rookieTerms(s, pr, book, best.p, best.value)
    const affordable = book.committed + terms.salary <= book.cap
    const { round } = slotAt(s, d, d.next)

    // Every selection is the owner's until he asks his GM to Complete the Draft (Jeff, Dec 17;
    // replaces the allowance). Only prospects he has cap room for; with none, the pick is passed.
    const open = teamId === s.userFranchiseId && !opts.delegated && !d.ownerDone && ownerDrafts(s)
      ? choices.filter((c) => book.committed + rookieTerms(s, pr, book, c.p, c.value).salary <= book.cap) : []
    if (open.length) {
      const perPosition = new Map<Position, number>()
      const shown = open.filter((c) => {
        const n = perPosition.get(c.p.position) ?? 0
        if (n >= 2) return false
        perPosition.set(c.p.position, n + 1)
        return true
      }).slice(0, IMPORTANCE.maxOptions)
      // At least one fits his Team Needs (Jeff, Dec 17): the best prospect there, unless he is far
      // below every choice shown. Judged on value, not the ranking, which marks down depth players.
      const needs = teamNeeds(s, teamId).needs
      if (needs.length && !shown.some((c) => needs.includes(c.p.position))) {
        const fit = open.filter((c) => needs.includes(c.p.position)).sort((x, y) => y.value - x.value)[0]
        const weakest = Math.min(...shown.map((c) => c.value))
        if (fit && fit.value >= weakest - DRAFT.needValueGap) shown.splice(Math.min(shown.length, IMPORTANCE.maxOptions - 1), 1, fit)
      }
      balanceSides(s, teamId, shown, open, needs)
      const options: AcquisitionOption[] = shown.map((c) => {
        const t = rookieTerms(s, pr, book, c.p, c.value)
        return { playerId: c.p.id, kind: 'draft', salary: t.salary, years: t.years, guarantee: guaranteeRule(s), ...assessProspect(s, book, c, t, pr.average) }
      })
      // Pre-negotiated trade-downs beside the prospects (§7 draft-day opportunities).
      options.push(...tradeDowns(s, d, d.next, (teamId) => ranked(s, pr, bookFor(teamId), prospects, 1)[0]))
      const id = `draft-${s.clock.leagueYear}-${d.next + 1}`
      const decision: PendingDecision = {
        id, kind: KIND, mandatory: true, createdOn: today(s),
        refs: { franchiseId: teamId, settingsKey: ownerSettingsKey(s), suggestedId: open[0]!.p.id, draftPick: String(d.next + 1), round: String(round), canSkip: 'yes' },
      }
      return { ...s, decisions: [...s.decisions, decision], acquisition: { ...a, offers: { ...a.offers, [id]: options } } }
    }
    // Teams may pass (Rules catalog): nobody it would use, or no cap room.
    const useful = best.role < 2 || best.needed
    if (useful && affordable) {
      s = select(s, best.p.id, terms)
      addToBook(book, best.p.position, best.value, terms.salary)
    } else s = select(s, null, null)
  }
  const a = acquisitionFor(s)
  return a.draft ? { ...s, acquisition: { ...a, draft: { ...a.draft, done: true } } } : s
}

/**
 * The owner's draft choice: one of the prospects shown (or a trade-down), or null to Complete the
 * Draft: his GM makes this selection and the rest of his (no passing, Jeff Dec 13).
 */
export function resolveDraftPick(s: GameState, decisionId: string, playerId: string | null): GameState {
  const d = s.decisions.find((x) => x.id === decisionId)
  const a = acquisitionFor(s)
  if (!d || !a.draft) return s
  const options = a.offers[decisionId] ?? []
  const chosen = options.find((o) => o.playerId === playerId) ?? null
  const { [decisionId]: _done, ...offers } = a.offers
  const next: GameState = { ...s, decisions: s.decisions.filter((x) => x.id !== decisionId), acquisition: { ...a, offers, usedDraft: a.usedDraft + 1 } }
  // Trading down: the selection now belongs to the other franchise, which makes it.
  if (chosen?.trade) return runDraft(executeTrade(next, chosen.trade))
  if (!chosen) {
    const b = acquisitionFor(next)
    return runDraft({ ...next, acquisition: { ...b, draft: { ...b.draft!, ownerDone: true } } })
  }
  return runDraft(select(next, chosen.playerId, { salary: chosen.salary, years: chosen.years }))
}

/**
 * Trade-down offers for the owner's selection (§7): franchises picking later this round whose
 * top prospect now would start for them give their own selection plus the smallest extra pick
 * that makes it fair on the chart to the owner; they pay a premium for the player they want.
 */
function tradeDowns(s: GameState, d: DraftState, index: number, topFor: (teamId: string) => Candidate | undefined): AcquisitionOption[] {
  if (!picksTradable(s)) return []
  const owner = s.userFranchiseId
  const n = s.franchises.length
  const ours: PickRef = slotAt(s, d, index).pick
  const oursPts = pickPoints(s, owner, ours)
  const seen = new Set<string>()
  const out: { option: AcquisitionOption; gain: number }[] = []
  for (let j = index + 1; j < Math.min(d.order.length, index + n); j++) {
    const buyer = selectorAt(s, d, j)
    if (buyer === owner || seen.has(buyer)) continue
    seen.add(buyer)
    const top = topFor(buyer)
    if (!top || top.role !== 0) continue
    const theirs: PickRef = slotAt(s, d, j).pick
    const short = oursPts - pickPoints(s, owner, theirs)
    const extra = picksOf(s, buyer)
      .filter((p) => !samePick(p, theirs))
      .map((p) => ({ p, mine: pickPoints(s, owner, p), theirs: pickPoints(s, buyer, p) }))
      .filter((x) => x.mine >= short)
      .sort((x, y) => x.mine - y.mine)[0]
    if (!extra) continue
    // The buyer's view: our selection is worth a premium to the franchise that wants the player there now.
    if (pickPoints(s, buyer, ours) * DRAFT.tradeUpPremium < pickPoints(s, buyer, theirs) + extra.theirs) continue
    const trade = { a: { teamId: owner, players: [], picks: [ours] }, b: { teamId: buyer, players: [], picks: [theirs, extra.p] } }
    const gain = (pickPoints(s, owner, theirs) + extra.mine - oursPts) / Math.max(1, oursPts)
    out.push({
      gain,
      option: {
        playerId: `trade:${buyer}`, kind: 'tradeDown', salary: 0, years: 0, guarantee: guaranteeRule(s), trade,
        pros: [`Pick ${j + 1} and a ${extra.p.year} round ${extra.p.round} pick`, ...(gain > 0.05 ? ['More value on the chart'] : [])],
        cons: [`Lose pick ${index + 1}`],
      },
    })
  }
  return out.sort((x, y) => y.gain - x.gain).slice(0, TRADES.tradeDownOffers).map((x) => x.option)
}

/**
 * Before the Draft (§6 scouting cadence): each franchise turns most of its remaining scouting
 * capacity on the prospects, keeping the rest for surprises during the year.
 */
export function focusOnProspects(s: GameState): GameState {
  const prospects = prospectsLeft(s)
  if (!prospects.length) return s
  const views = { ...s.scouting.views }
  const capacity = { ...s.scouting.capacity }
  for (const f of s.franchises) {
    const c = capacity[f.id]
    if (!c || c.year !== s.clock.leagueYear) continue
    const v = { ...views[f.id] }
    for (const p of prospects) v[p.id] = viewFor(s, v, f.id, p)
    const spend = Math.max(0, (c.total * (1 - SCOUTING.reserve * (1 - DRAFT.preDraftFocus)) - c.used))
    const used = allocateScouting(s, f.id, v, spend, prospects)
    capacity[f.id] = { ...c, used: c.used + used }
    views[f.id] = v
  }
  return { ...s, scouting: { views: pruneViews(s, views), capacity } }
}

/** The Draft opens: order fixed from the format, prospects scouted, selections made until the owner's first choice. */
export function openDraft(s: GameState): GameState {
  if (!draftThisYear(s)) return s
  const format = optionRule(s, 'DRAFT_FORMAT', 'None')
  if (format === 'None') return s
  const rounds = numberRule(s, 'DRAFT_ROUNDS', 9)
  const order = draftOrder(s, format, rounds)
  const draft: DraftState = { year: s.clock.leagueYear, format, rounds, order, ...(order.length > rounds * s.franchises.length ? { sizes: Array.from({ length: rounds }, () => order.length / rounds) } : {}), next: 0, selections: [], done: false }
  return runDraft({ ...focusOnProspects(s), acquisition: { ...acquisitionFor(s), draft } })
}

/** The Draft ends: any selections left are made without the owner; undrafted prospects are free agents. */
export function closeDraft(s: GameState): GameState {
  const open = new Set(s.decisions.filter((d) => d.kind === KIND && typeof d.refs.draftPick === 'string').map((d) => d.id))
  const cleared = { ...s, decisions: s.decisions.filter((d) => !open.has(d.id)) }
  const done = runDraft(cleared, { delegated: true })
  const a = acquisitionFor(done)
  return a.draft ? { ...done, acquisition: { ...a, draft: { ...a.draft, done: true } } } : done
}

/** Picks a franchise still holds in this year's Draft (Free Agency keeps money back for them). */
export function picksHeld(s: GameState, teamId: string): number {
  if (!draftThisYear(s) || optionRule(s, 'DRAFT_FORMAT', 'None') === 'None') return 0
  const year = s.clock.leagueYear
  const d = acquisitionFor(s).draft
  if (d && d.year === year) {
    let n = 0
    for (let i = d.next; i < d.order.length; i++) if (selectorAt(s, d, i) === teamId) n++
    return n
  }
  const rounds = numberRule(s, 'DRAFT_ROUNDS', 9)
  let n = 0
  for (let round = 1; round <= rounds; round++) for (const p of roundPicks(s, year, round)) if (pickOwner(s, p) === teamId) n++
  return n
}
