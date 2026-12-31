import type { ExpansionPick, ExpansionState } from '@/types/acquisition'
import type { GameState, PendingDecision } from '@/types/game'
import type { NewsItem } from '@/types/events'
import type { Player, Position } from '@/types/people'
import { acquisitionFor, contractYears, coversYear, FREE_AGENCY_SERVICE, positionsOf, regularTemplate, signPlayer, withMove } from '../acquisition/contracts'
import { acceptableSalary, addToBook, certaintyOf, openBook, pricing, relativeOf, rosterGain, valueOf, withoutValue, type TeamBook } from '../acquisition/pricing'
import { phaseKey } from '../events/engine'
import { positionLabel } from '../league/positions'
import { teamFullName, teamShortName } from '../league/teamNames'
import { optionRule } from '../rules/rules'
import { pruneViews, viewFor } from '../scouting/perception'
import { keyedRng } from '../staff/staff'
import { ageThresholds } from '../talent/thresholds'

// The Expansion Draft (Jeff, Dec 31). Every club protects some of its players in the New Year; before
// Free Agency opens, the new clubs take turns choosing from the rest, by their own needs and their own
// staff's opinions. A chosen player brings his contract along; one whose contract is up, but whose
// rights his club still holds, agrees terms with the new club.

export const PROTECT_KIND = 'expansionProtect'
export const expansionNow = (s: GameState): ExpansionState | undefined => {
  const x = acquisitionFor(s).expansion
  return x?.year === s.clock.leagueYear ? x : undefined
}

/** Players a club could lose, so has to think about: under contract, or still its to keep. One free to leave isn't anyone's to give. */
export function exposed(s: GameState, teamId: string): Player[] {
  const rule = optionRule(s, 'FREE_AGENCY', 'Unrestricted')
  const held = (p: Player) => rule === 'Reserve' || rule === 'Limited' || (rule === 'Service-Based' && p.seasons < FREE_AGENCY_SERVICE(s))
  return s.players.filter((p) => p.teamId === teamId && (coversYear(p.contract, s.clock.leagueYear) || held(p)))
}

/** What his age does to his worth over the next few years: less near the end, a little more while he is still getting better. */
function lasting(s: GameState, p: Player): number {
  const age = s.clock.leagueYear - p.birthYear
  const th = ageThresholds(s, p.position)
  return age >= th.decline ? 0.8 ** (1 + age - th.decline) : age < th.peak ? 1.15 : 1
}

/** The players a club would least like to lose, in its own staff's eyes: what each means to the team, less for one near the end. */
export function protectionOrder(s: GameState, teamId: string): Player[] {
  const pr = pricing(s)
  const book = openBook(s, teamId, Infinity)
  const score = (p: Player) => {
    const value = valueOf(s, book, p)
    // What the team would miss, and, for a good man behind a better one, what another club would see in him.
    return (rosterGain(s, pr, p.position, withoutValue(book, p.position, value), value) + 0.35 * rosterGain(s, pr, p.position, [], value)) * lasting(s, p)
  }
  return exposed(s, teamId).map((p) => ({ p, k: score(p) })).sort((a, b) => b.k - a.k).map((x) => x.p)
}

export const suggestedList = (s: GameState, teamId: string, count: number): string[] => protectionOrder(s, teamId).slice(0, count).map((p) => p.id)

/** Asks the owner for his list, unless he can protect everyone. */
export function askForList(s: GameState): GameState {
  const x = expansionNow(s)
  if (!x?.draft || x.protected || s.decisions.some((d) => d.kind === PROTECT_KIND)) return s
  if (exposed(s, s.userFranchiseId).length <= x.draft.protect) return s
  const d: PendingDecision = { id: `protect-${x.year}`, kind: PROTECT_KIND, mandatory: true, createdOn: s.clock.date, refs: { franchiseId: s.userFranchiseId } }
  return { ...s, decisions: [...s.decisions, d] }
}

const withExpansion = (s: GameState, x: ExpansionState): GameState => ({ ...s, acquisition: { ...acquisitionFor(s), expansion: x } })

/** The owner's list. He can change it until the New Year is over. */
export function protectPlayers(s: GameState, ids: string[]): GameState {
  const x = expansionNow(s)
  if (!x?.draft || x.done || s.clock.phase !== 'StartOfLeagueYear') return s
  const mine = new Set(exposed(s, s.userFranchiseId).map((p) => p.id))
  const list = [...new Set(ids)].filter((id) => mine.has(id)).slice(0, x.draft.protect)
  return { ...withExpansion(s, { ...x, protected: list }), decisions: s.decisions.filter((d) => d.kind !== PROTECT_KIND) }
}

/** Before Free Agency: the new clubs choose, in turns, from the players nobody protected. */
export function holdExpansionDraft(start: GameState): GameState {
  const x = expansionNow(start)
  if (!x || x.done) return start
  if (!x.draft) return withExpansion(start, { ...x, done: true })
  let s = start
  const { protect, more, picks, lose } = x.draft
  const open = new Map<string, Player[]>()
  // Who each club would keep next, once it loses someone.
  const next = new Map<string, string[]>()
  for (const f of s.franchises) {
    if (x.teamIds.includes(f.id)) continue
    const kept = new Set(f.id === s.userFranchiseId && x.protected ? x.protected : suggestedList(s, f.id, protect))
    open.set(f.id, exposed(s, f.id).filter((p) => !kept.has(p.id)))
    next.set(f.id, protectionOrder(s, f.id).map((p) => p.id).filter((id) => !kept.has(id)))
  }
  const pr = pricing(s)
  const books = new Map<string, TeamBook>(x.teamIds.map((id) => [id, openBook(s, id, Infinity)]))
  const want = new Map(positionsOf(regularTemplate(s)))
  const lost = new Map<string, number>()
  const selections: ExpansionPick[] = []
  const order = [...x.teamIds].sort((a, b) => keyedRng(a, 'expansion', x.year).next() - keyedRng(b, 'expansion', x.year).next())
  for (let round = 0; round < picks; round++) {
    for (const teamId of round % 2 ? [...order].reverse() : order) {
      const book = books.get(teamId)!
      const depth = (pos: Position) => book.depth.get(pos) ?? []
      let best: { p: Player; from: string; value: number; k: number; terms: { salary: number; years: number } | null } | null = null
      for (const [from, list] of open) {
        if ((lost.get(from) ?? 0) >= lose) continue
        for (const p of list) {
          if (depth(p.position).length >= (want.get(p.position) ?? 0)) continue
          const value = valueOf(s, book, p)
          const k = rosterGain(s, pr, p.position, depth(p.position), value) * lasting(s, p)
          if (best && k <= best.k) continue
          const terms = coversYear(p.contract, x.year) ? null : { salary: acceptableSalary(s, pr, p), years: contractYears(s, teamId, p, relativeOf(pr, value), certaintyOf(s, book, p)) }
          if (book.committed + (terms?.salary ?? p.contract!.salary) > book.cap) continue
          best = { p, from, value, k, terms }
        }
      }
      if (!best) continue
      const { p, from, value, terms } = best
      selections.push({ teamId, from, playerId: p.id })
      lost.set(from, (lost.get(from) ?? 0) + 1)
      const left = next.get(from)!.filter((id) => id !== p.id)
      const pulled = new Set(left.slice(0, more))
      next.set(from, left.slice(more))
      open.set(from, open.get(from)!.filter((o) => o.id !== p.id && !pulled.has(o.id)))
      addToBook(book, p.position, value, terms?.salary ?? p.contract!.salary)
      s = terms ? signPlayer(s, p.id, teamId, terms, 'expansion') : { ...s, players: s.players.map((q) => (q.id === p.id ? { ...q, teamId, reservedBy: undefined } : q)) }
    }
  }
  // How each came to his new club, and what its staff make of him.
  const to = new Map(selections.map((x) => [x.playerId, x]))
  s = { ...s, players: s.players.map((p) => {
    const m = to.get(p.id)
    if (!m) return p
    const before = start.players.find((q) => q.id === p.id)!
    return withMove(s, { ...p, moves: before.moves }, { how: 'expansion', from: m.from })
  }) }
  const views = { ...s.scouting.views }
  for (const m of selections) {
    const p = s.players.find((q) => q.id === m.playerId)!
    views[m.teamId] = { ...views[m.teamId], [p.id]: viewFor(s, { ...views[m.teamId] }, m.teamId, p, true) }
  }
  s = { ...s, scouting: { ...s.scouting, views: pruneViews(s, views) } }
  return report(withExpansion(s, { ...x, selections, done: true }))
}

/** What the owner lost, as he would hear it. */
function report(s: GameState): GameState {
  const x = expansionNow(s)!
  const say = (m: ExpansionPick) => {
    const p = s.players.find((q) => q.id === m.playerId)!
    return `${p.firstName} ${p.lastName} (${positionLabel(s, p.position)}) to ${teamShortName(s, s.franchises.find((f) => f.id === m.teamId)!)}`
  }
  const mine = x.selections.filter((m) => m.from === s.userFranchiseId)
  const clubs = x.teamIds.map((id) => s.franchises.find((f) => f.id === id)!)
  const each = clubs.map((f) => `The ${teamFullName(f)} chose ${x.selections.filter((m) => m.teamId === f.id).length} players.`).join(' ')
  const item: NewsItem = {
    id: `news-expansion-draft-${x.year}`,
    headline: mine.length ? `The Expansion Draft Takes ${mine.length} of Your Players` : 'The Expansion Draft Passes You By',
    description: `${mine.length ? `You lose ${mine.map(say).join(', ')}.` : 'None of your players was chosen.'} ${each} They can fill the rest of their rosters in Free Agency.`,
    category: 'franchise', year: x.year, phase: s.clock.phase, date: s.clock.date, display: 'breaking',
    presentedIn: phaseKey(x.year, s.clock.phase), teamId: s.userFranchiseId, relevance: 90,
  }
  return { ...s, events: { ...s.events, news: [item, ...s.events.news] } }
}
