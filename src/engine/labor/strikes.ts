import { STRIKE } from '@/data/labor'
import type { NewsItem } from '@/types/events'
import type { GameState, PendingRuleChange, RuleEnactment } from '@/types/game'
import type { ActiveStrike, LaborState } from '@/types/league'
import { phaseKey } from '../events/engine'
import { removeUnavailabilityFrom, today } from '../league/availability'
import { fillRosters } from '../league/universe/acquisition'
import { deciderOf, rosterValues } from '../scouting/perception'
import { getRule } from '../rules/rules'
import { formatRuleValue, proposedRules, validatePending } from '../rules/validate'
import { regularSeasonGames } from '../rules/competition'
import { createRng } from '../util/rng'
import { addLostTrust, applyRuleLeverage } from './conditions'
import { currentSalary } from './market'
import { releasePlayer } from '../acquisition/contracts'
import { targetRelations } from './relations'

// Strikes (Labor Relations §14-23; Rules §6). Sustained poor Labor Relations, enough leverage and
// (usually) organized players can lead to a strike at the start of the regular season. Striking
// players stay under contract but can't play and aren't paid; replacement players keep the
// league running. Each Game Week the players may settle, more likely as conditions improve and
// unpaid weeks mount. The commissioner can offer a package of concessions: strike-eligible rules
// changed immediately, in either direction, past the annual limits but within bounds; accepted,
// it takes effect at once and ends the strike; rejected, nothing changes. All numbers are
// placeholders (data/labor.ts).

const withLabor = (s: GameState, labor: LaborState): GameState => (s.leagueFinances ? { ...s, leagueFinances: { ...s.leagueFinances, labor } } : s)

function news(s: GameState, id: string, headline: string, description: string, display: NewsItem['display'], consequence?: string): GameState {
  const item: NewsItem = {
    id: `news-${id}`,
    headline,
    description,
    consequence,
    category: 'league',
    year: s.clock.leagueYear,
    phase: s.clock.phase,
    date: s.clock.date,
    display,
    presentedIn: phaseKey(s.clock.leagueYear, s.clock.phase),
    relevance: 95,
  }
  const dialogQueue = display === 'dialog' ? [...s.events.dialogQueue, item.id] : s.events.dialogQueue
  return { ...s, events: { ...s.events, news: [item, ...s.events.news], dialogQueue } }
}

/** Poor years in a row, this one included, from the yearly labor snapshots. */
export function poorYears(s: GameState): number {
  const lf = s.leagueFinances
  if (!lf || lf.labor.relations >= STRIKE.poorRelations) return 0
  let n = 1
  const past = [...lf.history].sort((a, b) => b.year - a.year)
  for (const r of past) {
    if (r.year >= s.clock.leagueYear) continue
    if (!r.labor || r.labor.relations >= STRIKE.poorRelations) break
    n++
  }
  return n
}

/** This year's chance of a strike beginning, 0 when one can't (§15.2). */
export function strikeChance(s: GameState): number {
  const labor = s.leagueFinances?.labor
  if (!labor || labor.strike || !s.options.allowLaborStoppages) return 0
  if (labor.bargainingPower < STRIKE.minBargainingPower) return 0
  const years = poorYears(s)
  if (years < STRIKE.poorYearsNeeded) return 0
  const chance = Math.min(STRIKE.maxChance, STRIKE.baseChance + STRIKE.perExtraPoorYear * (years - STRIKE.poorYearsNeeded))
  return chance * (labor.collectiveAction ? 1 : STRIKE.unorganizedFactor)
}

/**
 * Start of the Regular Season, before rosters are set (§15.3, §25.4): maybe begin a strike. About
 * nine in ten rostered players walk out; replacement players fill the available rosters.
 */
export function considerStrike(s: GameState): GameState {
  const lf = s.leagueFinances
  if (!lf) return s
  const rng = createRng(s.rngState)
  if (!(rng.next() < strikeChance(s))) return { ...s, rngState: rng.state() }

  const id = `strike-${s.clock.leagueYear}`
  const at = today(s)
  let participants = 0
  const players = s.players.map((p) => {
    if (!p.teamId || !(rng.next() < STRIKE.participation)) return p
    participants++
    return { ...p, unavailability: [...p.unavailability, { type: 'STRIKE' as const, startDate: at, expirationDate: null, sourceId: id }] }
  })
  const strike: ActiveStrike = { id, startedYear: s.clock.leagueYear, startedOn: s.clock.date, unpaidWeeks: 0, participants, lastOfferWeek: null }
  let next: GameState = withLabor({ ...s, players, rngState: rng.state() }, { ...lf.labor, strike })
  next = fillRosters(next) // replacement players for the available rosters (§18.3)
  next = news(
    next,
    id,
    'Players Go on Strike',
    `${participants} players have walked out over pay and working conditions. Replacement players will take the field.`,
    'dialog',
    'Every game played during the strike costs the league fans. You can offer concessions on the League Rules screen, or wait for the players to return.',
  )
  return { ...next, decisions: [...next.decisions, { id: `decision-${id}`, kind: 'strikeOnset', mandatory: false, createdOn: s.clock.date, refs: { strikeId: id } }] }
}

/** This week's chance the players settle on their own (§22.3). */
export function settlementChance(s: GameState): number {
  const labor = s.leagueFinances?.labor
  if (!labor?.strike) return 0
  const S = STRIKE.settle
  const target = targetRelations(s).target
  const chance =
    S.base +
    S.perRelationsPoint * Math.max(0, labor.relations - (S.settleRelations - 20)) +
    S.perTargetPoint * Math.max(0, target - labor.relations) +
    S.perUnpaidWeek * labor.strike.unpaidWeeks -
    S.bargainingDrag * (labor.bargainingPower / 100)
  return Math.min(S.max, Math.max(0, chance))
}

/** End the strike: strikers return, rosters drop back to their limits, news (§22.6). */
export function endStrike(s: GameState, settledBy: 'package' | 'returned'): GameState {
  const lf = s.leagueFinances
  const strike = lf?.labor.strike
  if (!lf || !strike) return s
  const record = {
    id: strike.id,
    startedYear: strike.startedYear,
    startedOn: strike.startedOn,
    endedOn: s.clock.date,
    unpaidWeeks: strike.unpaidWeeks,
    participants: strike.participants,
    settledBy,
  }
  const labor: LaborState = { ...lf.labor, strike: null, strikes: [...lf.labor.strikes, record] }
  let next = withLabor({ ...s, players: removeUnavailabilityFrom(s.players, strike.id) }, labor)
  next = trimRosters(next)
  next = { ...next, decisions: next.decisions.filter((d) => d.refs.strikeId !== strike.id) }
  return news(
    next,
    `${strike.id}-end`,
    settledBy === 'package' ? 'Strike Settled: Players Accept the League’s Offer' : 'Strike Ends: Players Return to Work',
    `After ${strike.unpaidWeeks} unpaid week${strike.unpaidWeeks === 1 ? '' : 's'}, the players are back. Replacement players not needed will be released.`,
    'breaking',
  )
}

/**
 * Returning-player overages are resolved before the next Game Week (Draft 8 update): at each
 * position, the best available players up to the roster template stay; the rest are released,
 * their guarantees still owed (Player Acquisition §3).
 */
export function trimRosters(s: GameState): GameState {
  const at = today(s)
  const release: string[] = []
  for (const f of s.franchises) {
    for (const [position, perTeam] of Object.entries(s.league.universe.roster)) {
      const here = s.players
        .filter((p) => p.teamId === f.id && p.position === position && !p.unavailability.some((u) => u.startDate <= at && (u.expirationDate === null || at < u.expirationDate)))
      // GM's organizational usefulness, recalculated after each release (Player Attributes §9).
      const views = s.scouting.views[f.id] ?? {}
      const who = deciderOf(s, f.id)
      let keep = here
      while (keep.length > (perTeam ?? 0)) {
        const worst = rosterValues(s, f.id, keep, views, who).at(-1)!.p
        release.push(worst.id)
        keep = keep.filter((p) => p !== worst)
      }
    }
  }
  return release.reduce((next, id) => releasePlayer(next, id), s)
}

/**
 * Each Game Week during a strike (§25.6): first the players may settle (then the week is normal);
 * otherwise striking players' pay is withheld for regular-season weeks, unpaid weeks mount, and
 * the game counts toward the popularity damage.
 */
export function strikeWeek(s: GameState): GameState {
  const lf = s.leagueFinances
  const strike = lf?.labor.strike
  if (!lf || !strike) return s
  const rng = createRng(s.rngState)
  if (rng.next() < settlementChance(s)) return endStrike({ ...s, rngState: rng.state() }, 'returned')

  const regular = s.clock.phase === 'RegularSeason'
  const withheld = { ...lf.labor.withheldPay }
  if (regular) {
    const games = Math.max(1, regularSeasonGames(s))
    for (const p of s.players) {
      if (!p.teamId || !p.unavailability.some((u) => u.sourceId === strike.id)) continue
      withheld[p.teamId] = (withheld[p.teamId] ?? 0) + (currentSalary(s, p) ?? 0) / games
    }
  }
  const year = s.clock.leagueYear
  const labor: LaborState = {
    ...lf.labor,
    strike: { ...strike, unpaidWeeks: strike.unpaidWeeks + (regular ? 1 : 0) },
    withheldPay: withheld,
    strikeGames: { ...lf.labor.strikeGames, [year]: (lf.labor.strikeGames[year] ?? 0) + 1 },
  }
  return withLabor({ ...s, rngState: rng.state() }, labor)
}

// ---- Concession packages (Rules §6) ----

/** Rules that can change during a strike: the catalog's strike-eligible rules. */
export const strikeRules = () => ['SALARY_CAP', 'SALARY_FLOOR', 'MINIMUM_SALARY', 'MAXIMUM_PLAYER_SALARY', 'PLAYER_PENSION_CONTRIBUTION'].filter((id) => getRule(id).strikeEligible)

/** Problems with a package: bounds, steps, options and prerequisites; annual limits don't apply. */
export function packageIssues(s: GameState, changes: PendingRuleChange[]) {
  const allowed = new Set(strikeRules())
  const issues = validatePending(s, changes, { strike: true })
  for (const c of changes) if (!allowed.has(c.ruleId)) issues.push({ ruleId: c.ruleId, message: "Can't be part of a strike settlement." })
  return issues
}

/** Target Labor Relations now and with the package in force: what the players weigh (§22.2). */
export function packagePreview(s: GameState, changes: PendingRuleChange[]) {
  const before = targetRelations(s).target
  const withPackage = { ...s, rules: { ...s.rules, enacted: proposedRules(s.rules.enacted, changes) } }
  return { before, after: targetRelations(withPackage).target }
}

export function packageAcceptance(s: GameState, changes: PendingRuleChange[]): number {
  const strike = s.leagueFinances?.labor.strike
  if (!strike || !changes.length) return 0
  const { before, after } = packagePreview(s, changes)
  const P = STRIKE.package
  return Math.min(P.max, Math.max(0, P.perTargetPoint * (after - before) + P.perUnpaidWeek * strike.unpaidWeeks))
}

const weekKey = (s: GameState) => `${s.clock.leagueYear}:${s.clock.phase}:${s.clock.gameWeek ?? 0}`
export const canOfferPackage = (s: GameState) => !!s.leagueFinances?.labor.strike && s.leagueFinances.labor.strike.lastOfferWeek !== weekKey(s)

/**
 * Offer a package. Accepted: every change takes effect now (recorded as a strike settlement,
 * Lost Trust for any benefit taken back) and the strike ends. Rejected: nothing changes. One
 * offer a Game Week.
 */
export function offerPackage(s: GameState, changes: PendingRuleChange[]): { state: GameState; accepted: boolean } {
  const lf = s.leagueFinances
  const strike = lf?.labor.strike
  if (!lf || !strike || !canOfferPackage(s) || !changes.length || packageIssues(s, changes).length) return { state: s, accepted: false }
  const rng = createRng(s.rngState)
  const accepted = rng.next() < packageAcceptance(s, changes)
  let next: GameState = withLabor({ ...s, rngState: rng.state() }, { ...lf.labor, strike: { ...strike, lastOfferWeek: weekKey(s) } })
  const summary = changes
    .map((c) => {
      const d = getRule(c.ruleId)
      return `${d.name}: ${formatRuleValue(d, s.rules.enacted[c.ruleId])} to ${formatRuleValue(d, c.value)}`
    })
    .join('; ')
  if (!accepted) {
    return { state: news(next, `${strike.id}-offer-${weekKey(s)}`, 'Players Reject the League’s Offer', `The players turned down: ${summary}.`, 'breaking'), accepted }
  }
  const enactments: RuleEnactment[] = changes.map((c) => ({
    leagueYear: s.clock.leagueYear,
    ruleId: c.ruleId,
    from: s.rules.enacted[c.ruleId] ?? null,
    to: c.value,
    viaStrikePackage: true,
  }))
  const before = next
  next = {
    ...next,
    rules: {
      ...next.rules,
      enacted: proposedRules(next.rules.enacted, changes),
      history: [...next.rules.history, ...enactments],
      // A pending change to a rule just settled is overtaken by the settlement.
      pending: next.rules.pending.filter((p) => !changes.some((c) => c.ruleId === p.ruleId)),
    },
  }
  next = applyRuleLeverage(before, addLostTrust(before, next, enactments))
  next = news(next, `${strike.id}-package`, 'League Makes Concessions', `Effective immediately: ${summary}.`, 'breaking')
  return { state: endStrike(next, 'package'), accepted }
}
