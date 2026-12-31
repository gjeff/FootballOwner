import { TRADES } from '@/data/acquisition'
import type { AcquisitionOption, PickRef, TradeProposal } from '@/types/acquisition'
import type { GameState, PendingDecision } from '@/types/game'
import { isOnePlatoon, positionLabel } from '../league/positions'
import type { Position } from '@/types/people'
import type { Evaluator } from '@/types/scouting'
import { ORG_VALUE } from '@/data/scouting'
import { keyedRng } from '../staff/staff'
import { ageThresholds } from '../talent/thresholds'
import { startersFor } from '../scouting/perception'
import { openBook, valueOf } from './pricing'
import { isAvailable, today } from '../league/availability'
import { acquisitionFor, guaranteeRule, positionsOf, regularTemplate } from './contracts'
import { playerRow, type RosterRow } from '../scouting/rosterView'
import { pickLabel } from './picks'
import type { Deal, Voice } from './requests'
import { teamFullName } from '../league/teamNames'
import { formatSalary } from '@/utils/format'

// What the owner sees on a personnel decision (Player Acquisition §4): perceived evaluations and
// Certainty from the usual player displays, the firm terms and the GM's pros, cons and pick.
// Never hidden ratings.

export interface DecisionCard extends AcquisitionOption {
  /** The player (absent on a trade-down). */
  row: RosterRow | null
  /** A trade-down shown as a deal. */
  deal: DealView | null
  suggested: boolean
  /** Why consider him: one or two sentences, like the staff shortlists. */
  pitch: string
}

export interface DecisionView {
  title: string
  intro: string
  cards: DecisionCard[]
  /** The decline choice, if declining is allowed, and its label. */
  skip: string | null
  /** What the decline choice does, for its confirmation. */
  skipNote: string
  action: string
  /** The owner's positions of need and strength, as his GM sees them (signings and the Draft). */
  needs: string[]
  strengths: string[]
  /** Points either side of each value dot: the same for every card, wide enough for all of them. */
  scale: number
  /** The other evaluators' notches on the cards. */
  legend: Evaluator[]
}

type BaseView = Pick<DecisionView, 'title' | 'intro' | 'cards' | 'skip' | 'skipNote' | 'action'>

function baseView(s: GameState, d: PendingDecision): BaseView | null {
  const options = acquisitionFor(s).offers[d.id]
  if (!options) return null
  const teamId = String(d.refs.franchiseId ?? s.userFranchiseId)
  const cards = options.flatMap((o): DecisionCard[] => {
    if (o.trade) return [{ ...o, row: null, deal: { ...tradeView(s, o.trade, 0), pros: o.pros, cons: o.cons, recommended: false }, suggested: false, pitch: '' }]
    const p = s.players.find((x) => x.id === o.playerId)
    return p ? [{ ...o, row: playerRow(s, teamId, p), deal: null, suggested: d.refs.suggestedId === o.playerId, pitch: '' }] : []
  })
  const kind = options[0]?.kind
  if (d.kind === 'importantRelease') {
    const n = Number(d.refs.cuts ?? 1)
    return {
      title: `Final cuts: ${positionLabel(s, d.refs.position as never)}`,
      intro: `${n === 1 ? 'One player has' : `${n} players have`} to go before the season. Choose the next release; your GM and head coach have marked their choices.`,
      cards, skip: null, skipNote: '', action: 'Release',
    }
  }
  if (kind === 'draft') {
    return {
      title: `Draft: round ${d.refs.round}, pick ${d.refs.draftPick}`,
      intro: 'You are on the clock. Each prospect has agreed his terms: selecting him signs him. Your GM has marked his pick. Keep choosing, or let him complete the Draft.',
      cards, skip: 'Complete the Draft', skipNote: 'Your GM makes this pick and the rest of your selections in this Draft.', action: 'Select',
    }
  }
  if (kind === 'resign') {
    return {
      title: 'Contract renewal',
      intro: 'His contract has expired. These are the terms he has agreed to; let him go and he tests the market.',
      cards, skip: 'Let him go', skipNote: 'He goes to the open market.', action: 'Re-sign',
    }
  }
  if (typeof d.refs.founding === 'string') {
    const pick = Number(d.refs.founding)
    return {
      title: `Foundation player ${pick}`,
      intro: 'Every franchise is building its first roster, signing one player each in turn. These players would sign with you at these terms, after the other offers.'
        + (d.refs.canSkip === 'yes' ? ' Keep choosing, or let your GM fill out the roster.' : ''),
      cards, skip: d.refs.canSkip === 'yes' ? 'Fill out the Roster' : null, skipNote: 'Your GM completes the roster from here.', action: 'Sign',
    }
  }
  return {
    title: 'Free agency',
    intro: 'These players would sign with you at these firm terms, after the competing offers. Your GM has marked his pick.',
    cards, skip: 'None of these', skipNote: 'None of these players will join you; your GM moves on.', action: 'Sign',
  }
}

// ---- Why consider him (Jeff, Dec 13: like the staff shortlists) ----

const PLURAL: Partial<Record<Position, string>> = {
  QB: 'Quarterbacks', RB: 'Running backs', WR: 'Receivers', TE: 'Tight ends', OL: 'Offensive linemen', DL: 'Defensive linemen',
  EDGE: 'Edge rushers', LB: 'Linebackers', DB: 'Defensive backs', K: 'Kickers', P: 'Punters',
}
const PLURAL_ONE_PLATOON: Partial<Record<Position, string>> = { RB: 'Backs', TE: 'Ends', EDGE: 'Ends', OL: 'Linemen', DL: 'Linemen' }
const OFFENSE: Position[] = ['QB', 'RB', 'WR', 'TE', 'OL']
const DEFENSE: Position[] = ['DL', 'EDGE', 'LB', 'DB']
const plural = (s: GameState, pos: Position) => (isOnePlatoon(s) ? PLURAL_ONE_PLATOON[pos] : undefined) ?? PLURAL[pos] ?? pos
const pickLine = <T>(id: string, salt: string, options: T[]): T => options[keyedRng(id, 'player-pitch', salt).int(0, options.length - 1)]!

const needsCache = new WeakMap<GameState, Map<string, { needs: Position[]; strengths: Position[] }>>()

/**
 * Positions of need and strength for a franchise, as its decider sees them: open starting spots
 * first, then positions whose starters sit well below (or above) the league's typical starters at
 * the same position, all seen through the same eyes.
 */
export function teamNeeds(s: GameState, teamId: string): { needs: Position[]; strengths: Position[] } {
  const hit = needsCache.get(s)?.get(teamId)
  if (hit) return hit
  const book = openBook(s, teamId, Infinity)
  const starters = startersFor(s)
  const at = today(s)
  const imp = (p: Position) => ORG_VALUE.importance[p]
  const rows = positionsOf(regularTemplate(s)).map(([pos]) => {
    const n = starters[pos]
    const mine = (book.depth.get(pos) ?? []).slice(0, n)
    // Each other franchise's starters here, through this franchise's eyes.
    const others = s.franchises.filter((f) => f.id !== teamId).map((f) => {
      const vals = s.players.filter((p) => p.teamId === f.id && p.position === pos && isAvailable(p, at)).map((p) => valueOf(s, book, p)).sort((a, b) => b - a).slice(0, n)
      return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null
    }).filter((x): x is number => x !== null).sort((a, b) => a - b)
    const typical = others.length ? others[Math.floor(others.length / 2)]! : null
    const avg = mine.length ? mine.reduce((a, b) => a + b, 0) / mine.length : 0
    return { pos, open: n - mine.length, gap: typical === null ? 0 : avg - typical }
  })
  const needs = [
    ...rows.filter((r) => r.open > 0).sort((a, b) => b.open - a.open || imp(b.pos) - imp(a.pos)).map((r) => r.pos),
    ...rows.filter((r) => r.open === 0 && r.gap <= -3).sort((a, b) => a.gap - b.gap).map((r) => r.pos),
  ].slice(0, 3)
  const strengths = rows.filter((r) => r.open === 0 && r.gap >= 3 && !needs.includes(r.pos)).sort((a, b) => b.gap - a.gap).map((r) => r.pos).slice(0, 3)
  const out = { needs, strengths }
  const byTeam = needsCache.get(s) ?? new Map()
  byTeam.set(teamId, out)
  needsCache.set(s, byTeam)
  return out
}

function playerPitch(s: GameState, teamId: string, c: DecisionCard, cards: DecisionCard[], needs: Position[], strengths: Position[]): string {
  const p = s.players.find((x) => x.id === c.playerId)
  if (!p || !c.row) return ''
  const last = p.lastName
  const pos = p.position
  const age = s.clock.leagueYear - p.birthYear
  const th = ageThresholds(s, pos)
  const rows = cards.filter((x) => x.row)
  const best = rows.every((x) => x.row!.value <= c.row!.value)
  const topImportance = Math.max(...positionsOf(regularTemplate(s)).map(([x]) => ORG_VALUE.importance[x]))
  const settings = s.franchises.find((f) => f.id === teamId)?.settings
  const lean = settings ? settings.allocation.offense - settings.allocation.defense : 0
  const side = OFFENSE.includes(pos) ? 'Offense' : DEFENSE.includes(pos) ? 'Defense' : null
  const fits = !isOnePlatoon(s) && side && Math.abs(lean) >= 10 && (lean > 0) === (side === 'Offense')
  const cheapest = rows.length > 1 && rows.every((x) => x.salary >= c.salary)

  let lead: string
  if (c.suggested) lead = pickLine(p.id, 'gm', ['Your GM thinks he is the best fit for this roster.', `${last} is your GM's choice here.`])
  else if (best && ORG_VALUE.importance[pos] >= topImportance - 0.03) lead = `${plural(s, pos)} are the foundation of the roster, and he's the best of them here.`
  else if (best) lead = pickLine(p.id, 'best', ['On ability alone, he is the best player on this list.', `Your staff rate ${last} highest of this group.`])
  else if (fits) lead = `If you want to focus on ${side}, then ${last} might be the guy for you.`
  else if (cheapest) lead = pickLine(p.id, 'cheap', ['The most affordable choice here, without giving up much.', `${last} comes at the lowest price on this list.`])
  else if (age < th.peak) lead = pickLine(p.id, 'young', [`At ${age}, he still has room to grow.`, 'Young, and still getting better.'])
  else lead = pickLine(p.id, 'solid', [`A dependable option at ${positionLabel(s, pos)}.`, 'A steady player who would hold his own.'])

  const facts: string[] = []
  if (needs[0] === pos) facts.push(`${plural(s, pos)} are your biggest need.`)
  else if (needs.includes(pos)) facts.push(`He fills one of your needs.`)
  else if (strengths.includes(pos)) facts.push(`You are already strong there, so he would mostly add depth.`)
  if (c.row.spread >= 15) facts.push(pickLine(p.id, 'unknown', ["Your staff haven't seen much of him, which cuts both ways.", 'Little is known about him yet: he could be better or worse than he looks.']))
  else if (c.row.spread <= 6) facts.push("There's little doubt about what he is.")
  if (age >= th.decline) facts.push('He is past his prime, so think short-term.')
  return facts.length ? `${lead} ${facts[0]}` : lead
}

/** Everything the owner sees on a personnel decision: the cards with their blurbs, his needs, one scale. */
export function decisionView(s: GameState, d: PendingDecision): DecisionView | null {
  const base = baseView(s, d)
  if (!base) return null
  const teamId = String(d.refs.franchiseId ?? s.userFranchiseId)
  const choosing = d.kind === 'personnelAcquisition' && base.cards.some((c) => c.kind === 'sign' || c.kind === 'draft')
  const { needs, strengths } = choosing ? teamNeeds(s, teamId) : { needs: [], strengths: [] }
  const cards = base.cards.map((c) => (c.row && (c.kind === 'sign' || c.kind === 'draft') ? { ...c, pitch: playerPitch(s, teamId, c, base.cards, needs, strengths) } : c))
  // One scale for every card, wide enough for each uncertainty tail and evaluator notch (5-point steps, ±10 to ±25).
  const widest = Math.max(0, ...cards.flatMap((c) => (c.row ? [c.row.spread, ...c.row.others.map((o) => Math.abs(o.value - c.row!.value))] : [])))
  const scale = Math.min(25, Math.max(10, Math.ceil((widest + 1) / 5) * 5))
  const legend = [...new Set(cards.flatMap((c) => c.row?.others.map((o) => o.evaluator) ?? []))]
  return { ...base, cards, needs: needs.map((p) => positionLabel(s, p)), strengths: strengths.map((p) => positionLabel(s, p)), scale, legend }
}

/** One line for the Overview's attention list. */
export function describeDecision(s: GameState, d: PendingDecision): string {
  const options = acquisitionFor(s).offers[d.id] ?? []
  if (d.kind === 'importantRelease') return 'Final cuts: your GM and head coach want your call on a release.'
  if (d.kind === 'tradeOffer') return d.refs.source === 'incoming' ? 'A trade offer has come in for one of your players.' : 'Your GM has trade ideas for your weakest starting spot.'
  if (options[0]?.kind === 'resign') {
    const p = s.players.find((x) => x.id === options[0]!.playerId)
    return `${p ? `${p.firstName} ${p.lastName}` : 'A player'}'s contract has expired. Re-sign him?`
  }
  if (typeof d.refs.founding === 'string') return `Choose foundation player ${d.refs.founding} for your new roster.`
  if (typeof d.refs.draftPick === 'string') return `You're on the clock: round ${d.refs.round}, pick ${d.refs.draftPick}.`
  return 'Your GM has free agents ready to sign. Choose one, or none.'
}

// ---- Trades and owner requests (§7) ----

export interface DealItem {
  /** Player id, or a pick's label. */
  id: string
  label: string
  sub: string
  row: RosterRow | null
}

export interface DealView {
  kind: Deal['kind']
  title: string
  /** What the owner's franchise gives and gets. */
  give: DealItem[]
  get: DealItem[]
  terms: string | null
  pros: string[]
  cons: string[]
  recommended: boolean
  /** What the owner's staff say about it. */
  voices?: Voice[]
}

const money = (v: number) => formatSalary(Math.round(v))

function playerItem(s: GameState, teamId: string, id: string): DealItem {
  const p = s.players.find((x) => x.id === id)
  if (!p) return { id, label: 'Unknown player', sub: '', row: null }
  const c = p.contract
  const sub = c ? `${formatSalary(c.salary)}/yr through ${c.endYear}` : 'Unsigned'
  return { id, label: `${p.firstName} ${p.lastName}`, sub, row: playerRow(s, teamId, p) }
}

const pickItem = (p: PickRef): DealItem => ({ id: `${p.year}-${p.round}-${p.original}${p.extra ? '-x' : ''}`, label: `${pickLabel(p)} pick`, sub: '', row: null })

/** The owner's side and the other side of a trade. */
function sides(s: GameState, t: TradeProposal) {
  const mine = t.a.teamId === s.userFranchiseId ? t.a : t.b
  const theirs = t.a.teamId === s.userFranchiseId ? t.b : t.a
  return { mine, theirs }
}

function tradeView(s: GameState, t: TradeProposal, net: number): DealView {
  const { mine, theirs } = sides(s, t)
  const partner = s.franchises.find((f) => f.id === theirs.teamId)
  const salary = (ids: string[]) => ids.reduce((sum, id) => sum + (s.players.find((p) => p.id === id)?.contract?.salary ?? 0), 0)
  const change = salary(theirs.players) - salary(mine.players)
  const pros: string[] = []
  const cons: string[] = []
  if (net >= TRADES.minimumGain) pros.push('Your GM sees a clear gain')
  else if (net < 0) cons.push('Your GM thinks you give up more than you get')
  if (change < 0) pros.push(`Saves ${money(-change)}/yr in salary`)
  if (change > 0) cons.push(`Adds ${money(change)}/yr in salary`)
  if (mine.picks.some((p) => p.round === 1)) cons.push('Gives up a first-round pick')
  if (theirs.picks.length) pros.push(`Adds ${theirs.picks.length} draft pick${theirs.picks.length === 1 ? '' : 's'}`)
  return {
    kind: 'trade',
    title: partner ? `Trade with the ${teamFullName(partner)}` : 'Trade',
    give: [...mine.players.map((id) => playerItem(s, s.userFranchiseId, id)), ...mine.picks.map(pickItem)],
    get: [...theirs.players.map((id) => playerItem(s, s.userFranchiseId, id)), ...theirs.picks.map(pickItem)],
    terms: null, pros, cons, recommended: net >= TRADES.minimumGain,
  }
}

/** How the owner sees one deal from a request. */
export function dealView(s: GameState, deal: Deal): DealView {
  if (deal.kind === 'trade') {
    const v = tradeView(s, deal.trade, deal.net)
    // His GM speaks for himself when the staff are asked.
    const own = (x: string) => !!deal.voices && x.startsWith('Your GM')
    return { ...v, pros: v.pros.filter((x) => !own(x)), cons: v.cons.filter((x) => !own(x)), voices: deal.voices }
  }
  const item = playerItem(s, s.userFranchiseId, deal.playerId)
  const terms = `${formatSalary(deal.salary)}/yr · ${deal.years} yr${deal.years === 1 ? '' : 's'} · ${guaranteeRule(s)}`
  if (deal.kind === 'sign') {
    return {
      kind: 'sign', title: `Sign ${item.label}`, give: [], get: [{ ...item, sub: 'Free agent' }], terms,
      pros: [deal.role === 0 ? 'Would start' : 'Adds depth', ...(deal.net > 0 ? ['Good value'] : [])], cons: deal.net < 0 ? ['Costs more than your GM thinks he is worth'] : [],
      recommended: deal.net > 0,
    }
  }
  const p = s.players.find((x) => x.id === deal.playerId)
  const raise = p?.contract ? deal.salary - p.contract.salary : 0
  return {
    kind: 'extend', title: `Extend ${item.label}`, give: [], get: [item], terms,
    pros: ['Keeps him from free agency', ...(deal.net > 0 ? ['Good value'] : [])], cons: [...(raise > 0 ? [`Raise of ${money(raise)}/yr`] : []), ...(deal.doubts ?? [])],
    recommended: deal.net > 0,
  }
}

/** A trade decision (incoming offer or the GM's proposals) as deals. */
export function tradeDecisionView(s: GameState, d: PendingDecision): { title: string; intro: string; deals: DealView[] } | null {
  const trades = acquisitionFor(s).tradeOffers[d.id]
  if (!trades) return null
  const suggested = d.refs.suggested === '' ? null : Number(d.refs.suggested)
  const deals = trades.map((t, i) => ({ ...tradeView(s, t, 0), recommended: suggested === i, pros: tradeView(s, t, 0).pros.filter((x) => x !== 'Your GM sees a clear gain'), cons: tradeView(s, t, 0).cons.filter((x) => !x.startsWith('Your GM thinks')) }))
  const incoming = d.refs.source === 'incoming'
  return {
    title: incoming ? 'Trade offer' : 'Your GM proposes a trade',
    intro: incoming
      ? `Another franchise has made an offer. ${suggested === null ? 'Your GM advises against it.' : 'Your GM recommends accepting.'}`
      : 'Your GM has found trades for your weakest starting spot. Nothing happens unless you approve one.',
    deals,
  }
}
