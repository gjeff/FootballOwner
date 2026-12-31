import { describe, expect, it } from 'vitest'
import { getEra } from '@/data/eras'
import type { GameState } from '@/types/game'
import { buildOptions } from '../league/difficulty'
import { advance } from '../phases/advance'
import { createNewGame } from '../league/newGame'
import { estimatePayroll } from '../finance/estimators'
import { isAvailable, today } from '../league/availability'
import { closePeopleYear } from '../league/universe/lifecycle'
import { footballCapability } from '../league/universe/ratings'
import { ageThresholds } from '../talent/thresholds'
import { createStaffedGame, followGm, hireStaffAsSuggested, nextPhase, SUPPORTED } from '../testSupport'
import { contractYears, maxContractYears, offseasonTemplate, positionsOf, regularTemplate, releasePlayer, releaseTotal } from './contracts'
import { resolveAcquisition, runMarket } from './market'
import { annualWorth, pricing } from './pricing'
import { draftOrder, isProspect } from './draft'
import { chartPoints, pickOwner, pickPoints } from './picks'
import { executeTrade, tradesOpen, tradeValid, tradeWindow } from './trades'
import { acceptDeal, exploreExtension, exploreTradeOffers, exploreUpgrades } from './requests'

const config = (involvement: 'delegated' | 'standard' = 'standard') => ({
  startYear: 1890, cityId: 'canton-oh', teamLocationName: 'Canton', leagueName: 'L', teamCount: 6,
  options: { ...buildOptions('normal', getEra(1890)), personnelInvolvement: { freeAgency: involvement, draft: involvement } },
})

/** A brand-new league, staff hired, standing at the opening of its first Free Agency. */
function atFirstFreeAgency(involvement: 'delegated' | 'standard' = 'standard'): GameState {
  let s = hireStaffAsSuggested(createNewGame(config(involvement), 42))
  s = { ...s, decisions: s.decisions.filter((d) => d.mandatory) }
  return advance(s, { kind: 'endOfPhase' }).state
}

const roster = (s: GameState, teamId: string) => s.players.filter((p) => p.teamId === teamId)
const withRule = (s: GameState, id: string, value: string | number | null): GameState => ({ ...s, rules: { ...s.rules, enacted: { ...s.rules.enacted, [id]: value } } })

describe('a brand-new league (§9)', () => {
  it('starts with no rosters; the owner makes two foundational picks before he can auto-fill', () => {
    const fresh = createNewGame(config(), 42)
    expect(fresh.players.some((p) => p.teamId)).toBe(false)

    let s = atFirstFreeAgency()
    expect(s.clock.phase).toBe('FreeAgency')
    const first = s.decisions.find((d) => d.kind === 'personnelAcquisition')!
    expect(first.mandatory).toBe(true)
    expect(first.refs.canSkip).toBe('no')
    const options = s.acquisition.offers[first.id]!
    expect(options.length).toBeGreaterThan(0)
    expect(options.length).toBeLessThanOrEqual(3)
    // The players on the choice are held: nobody else signs them while he decides.
    for (const o of options) expect(s.players.find((p) => p.id === o.playerId)!.teamId).toBeNull()
    // A required pick can't be declined.
    expect(resolveAcquisition(s, first.id, null)).toBe(s)

    const pick = options.at(-1)!
    s = resolveAcquisition(s, first.id, pick.playerId)
    const signed = s.players.find((p) => p.id === pick.playerId)!
    expect(signed.teamId).toBe(s.userFranchiseId)
    // Executed at the displayed terms.
    expect(signed.contract).toMatchObject({ salary: pick.salary, startYear: 1890, endYear: 1890 + pick.years - 1, guarantee: 'Game-by-Game' })

    const second = s.decisions.find((d) => d.kind === 'personnelAcquisition')!
    expect(second.refs.founding).toBe('2')
    s = resolveAcquisition(s, second.id, s.acquisition.offers[second.id]![0]!.playerId)
    const third = s.decisions.find((d) => d.kind === 'personnelAcquisition')
    if (third) {
      expect(third.refs.canSkip).toBe('yes')
      s = resolveAcquisition(s, third.id, null) // Auto-fill Remaining Roster
    }
    expect(s.acquisition.founding?.done).toBe(true)
    expect(s.acquisition.closed).toBe(true)
    // Founding picks are not part of the Free Agency allowance.
    expect(s.acquisition.used.freeAgency).toBe(0)
    expect(roster(s, s.userFranchiseId).length).toBeGreaterThanOrEqual(2)
  })

  it('signs in turns, so no club runs ahead while the owner chooses (Jeff, Dec 17)', () => {
    let s = atFirstFreeAgency()
    for (let i = 0; i < 8; i++) {
      const d = s.decisions.find((x) => x.kind === 'personnelAcquisition' && x.refs.founding)!
      expect(d.refs.founding).toBe(String(i + 1))
      const counts = s.franchises.filter((f) => f.id !== s.userFranchiseId).map((f) => roster(s, f.id).length)
      expect(roster(s, s.userFranchiseId)).toHaveLength(i)
      expect(Math.max(...counts)).toBeLessThanOrEqual(i + 1)
      s = resolveAcquisition(s, d.id, String(d.refs.suggestedId))
    }
  })

  it('softens Player Compensation in the first market only', () => {
    const s = atFirstFreeAgency()
    const id = s.franchises[0]!.id
    const worth = (state: GameState, comp: number) => {
      const fin = state.finances[id]!
      return annualWorth({ ...state, finances: { ...state.finances, [id]: { ...fin, policies: { ...fin.policies, playerCompensation: comp } } } }, pricing(state), id, 50, 0)
    }
    const later = { ...s, acquisition: { ...s.acquisition, closed: true } }
    expect(worth(s, 100) / worth(s, 50)).toBeCloseTo(1.15)
    expect(worth(later, 100) / worth(later, 50)).toBeCloseTo(1.3)
  })

  it('gives the same choice every time from the same state (no rerolls)', () => {
    const s = atFirstFreeAgency()
    const again = runMarket({ ...s, decisions: [], acquisition: { ...s.acquisition, offers: {} } })
    const a = s.decisions.find((d) => d.kind === 'personnelAcquisition')!
    expect(again.acquisition.offers[a.id]).toEqual(s.acquisition.offers[a.id])
  })

  it('completes every regular-season roster before the preseason and cuts to the exact composition', () => {
    let s = followGm(atFirstFreeAgency('delegated'))
    expect(s.decisions.some((d) => d.kind === 'personnelAcquisition')).toBe(false)
    const offseason = offseasonTemplate(s)
    for (const f of s.franchises)
      for (const [pos, n] of positionsOf(offseason)) expect(roster(s, f.id).filter((p) => p.position === pos).length).toBeLessThanOrEqual(n)
    while (s.clock.phase !== 'RegularSeason') s = followGm(nextPhase(s, SUPPORTED))
    const at = today(s)
    for (const f of s.franchises)
      for (const [pos, n] of positionsOf(regularTemplate(s)))
        expect(roster(s, f.id).filter((p) => p.position === pos && isAvailable(p, at)).length).toBe(n)
    // Everyone on a roster is under contract for the year.
    expect(s.players.filter((p) => p.teamId).every((p) => p.contract && p.contract.endYear >= 1890)).toBe(true)
  })
})

describe('contracts (§3)', () => {
  it('never runs past the age cliff, and is longer for better-known, better players', () => {
    const s = createStaffedGame(config(), 42)
    const p = roster(s, s.userFranchiseId)[0]!
    const decline = ageThresholds(s, p.position).decline
    const at = (age: number) => ({ ...p, birthYear: 1890 - age })
    expect(contractYears(s, s.userFranchiseId, at(decline), 2, 100)).toBe(1)
    expect(contractYears(s, s.userFranchiseId, at(decline + 8), 2, 100)).toBe(1)
    expect(contractYears(s, s.userFranchiseId, at(decline - 1), 2, 100)).toBeLessThanOrEqual(1)
    expect(contractYears(s, s.userFranchiseId, at(22), 2, 100)).toBe(maxContractYears(s))
    expect(contractYears(s, s.userFranchiseId, at(22), 0.6, 100)).toBe(1)
    expect(maxContractYears(s)).toBe(3)
  })

  it('pays each player his contract, and a release owes only what its guarantee covers', () => {
    const s = createStaffedGame(config(), 42)
    const team = s.userFranchiseId
    const p = roster(s, team)[0]!
    const multi = { ...p, contract: { salary: 1000, startYear: 1890, endYear: 1892, guarantee: 'Game-by-Game' as const } }
    const base = { ...s, players: s.players.map((x) => (x.id === p.id ? multi : x)) }
    const payroll = (x: GameState) => estimatePayroll(x, team, 50).total

    expect(releaseTotal(base, multi)).toBe(0)
    const season = { ...multi, contract: { ...multi.contract, guarantee: 'Season Guaranteed' as const } }
    const full = { ...multi, contract: { ...multi.contract, guarantee: 'Fully Guaranteed' as const } }
    expect(releaseTotal(base, season)).toBe(1000)
    expect(releaseTotal(base, full)).toBe(3000)

    const released = releasePlayer({ ...base, players: base.players.map((x) => (x.id === p.id ? full : x)) }, p.id)
    expect(released.players.find((x) => x.id === p.id)).toMatchObject({ teamId: null, contract: null })
    expect(released.acquisition.obligations.filter((o) => o.playerId === p.id).map((o) => o.year)).toEqual([1890, 1891, 1892])
    // The owed salary stays in this year's payroll even though he's gone.
    const gone = releasePlayer(base, p.id)
    expect(payroll(released) - payroll(gone)).toBe(1000)
  })
})

describe('renewals and reserve rights (§5)', () => {
  it('settles every expiring contract before the open market', () => {
    let s = createStaffedGame(config('delegated'), 42)
    while (s.clock.leagueYear === 1890) s = followGm(nextPhase(s, SUPPORTED))
    // Through Free Agency (the Draft phase isn't used in 1890).
    while (s.clock.phase === 'StartOfLeagueYear' || s.clock.phase === 'FreeAgency') s = followGm(nextPhase(s, SUPPORTED))
    expect(s.players.filter((p) => p.teamId && (!p.contract || p.contract.endYear < 1891))).toHaveLength(0)
    expect(s.players.filter((p) => p.teamId && p.contract!.startYear === 1891).length).toBeGreaterThan(0)
  })

  it('under the reserve clause, a wanted player who refuses sits out with his rights held, then retires', () => {
    let s = createStaffedGame(config('delegated'), 42)
    while (s.clock.leagueYear === 1890) s = followGm(nextPhase(s, SUPPORTED))
    s = withRule(s, 'FREE_AGENCY', 'Reserve')
    // Every player's expectations far above what anyone will pay: they hold out.
    s = { ...s, leagueFinances: { ...s.leagueFinances!, labor: { ...s.leagueFinances!.labor, bargainingPower: 100 } } }
    const greedy = { ...s, players: s.players.map((p) => ({ ...p, attributes: { ...p.attributes, discipline: 1 }, character: 1 })) }
    const fa = followGm(nextPhase(greedy, SUPPORTED))
    const held = fa.players.filter((p) => !p.teamId && p.reservedBy)
    if (!held.length) return // nobody held out with this seed: nothing more to check
    const p = held[0]!
    // Only his own franchise may sign him.
    expect(fa.players.find((x) => x.id === p.id)!.reservedBy).toBe(p.reservedBy)
    // Two seasons without playing, then he retires.
    const sat = { ...fa, players: fa.players.map((x) => (x.id === p.id ? { ...x, lastContractYear: 1889 } : x)) }
    const after = closePeopleYear(sat)
    expect(after.players.some((x) => x.id === p.id)).toBe(false)
    const waiting = closePeopleYear({ ...fa, players: fa.players.map((x) => (x.id === p.id ? { ...x, lastContractYear: 1890 } : x)) })
    expect(waiting.players.some((x) => x.id === p.id) || waiting.retired.some((r) => r.id === p.id && r.reason !== 'involuntary')).toBe(true)
  })
})

describe('the Draft (§6)', () => {
  /** An 1890 league whose 1891 season has a Draft, standing at the Start of League Year 1891. */
  function withDraft(format = 'NFL-Style', rounds = 3): GameState {
    let s = createStaffedGame(config(), 42)
    while (s.clock.phase !== 'EndOfLeagueYear') s = nextPhase(s, SUPPORTED)
    const completed = { ...s.events.completed, DRAFT: { occurrenceCount: 1, firstOccurrenceYear: 1890, lastOccurrenceYear: 1890 } }
    s = { ...s, events: { ...s.events, completed }, rules: { ...s.rules, enacted: { ...s.rules.enacted, DRAFT_FORMAT: format, DRAFT_ROUNDS: rounds } } }
    return nextPhase(s, SUPPORTED)
  }

  it('orders selections by the format: worst first, snakes alternate, random drawn once', () => {
    const s = withDraft()
    const worst = draftOrder(s, 'NFL-Style', 2)
    const n = s.franchises.length
    expect(worst.slice(0, n)).toEqual(worst.slice(n))
    const pct = (id: string) => {
      const r = s.franchises.find((f) => f.id === id)!.seasons.at(-1)!
      return (r.wins + r.ties / 2) / (r.wins + r.losses + r.ties)
    }
    for (let i = 1; i < n; i++) expect(pct(worst[i]!)).toBeGreaterThanOrEqual(pct(worst[i - 1]!))
    const snake = draftOrder(s, 'Worst-Team-First Snake', 2)
    expect(snake.slice(n)).toEqual(worst.slice(0, n).reverse())
    const random = draftOrder(s, 'Random', 2)
    expect(random.slice(0, n)).toEqual(random.slice(n))
    expect(draftOrder(s, 'Random', 2)).toEqual(random)
    expect(draftOrder(s, 'Random Snake', 2).slice(n)).toEqual(random.slice(0, n).reverse())
  })

  it('keeps prospects out of Free Agency, signs every selection at its terms, then frees the undrafted', () => {
    let s = withDraft()
    const cls = s.players.filter((p) => p.entryYear === 1891).map((p) => p.id)
    expect(cls.length).toBeGreaterThan(0)
    s = followGm(nextPhase(s, SUPPORTED)) // Free Agency
    expect(s.clock.phase).toBe('FreeAgency')
    expect(s.players.filter((p) => cls.includes(p.id) && p.teamId)).toHaveLength(0)
    s = nextPhase(s, SUPPORTED) // the Draft opens
    expect(s.clock.phase).toBe('Draft')
    const pick = s.decisions.find((d) => d.kind === 'personnelAcquisition' && d.refs.draftPick)
    if (pick) {
      const option = s.acquisition.offers[pick.id]![1] ?? s.acquisition.offers[pick.id]![0]!
      s = resolveAcquisition(s, pick.id, option.playerId)
      const p = s.players.find((x) => x.id === option.playerId)!
      expect(p.teamId).toBe(s.userFranchiseId)
      expect(p.contract).toMatchObject({ salary: option.salary, endYear: 1891 + option.years - 1 })
      expect(p.drafted).toMatchObject({ year: 1891, overall: Number(pick.refs.draftPick), teamId: s.userFranchiseId })
      expect(s.acquisition.usedDraft).toBe(1)
    }
    s = followGm(s)
    const d = s.acquisition.draft!
    expect(d.done).toBe(true)
    for (const sel of d.selections.filter((x) => x.playerId)) {
      const p = s.players.find((x) => x.id === sel.playerId)!
      expect(p.teamId).toBe(sel.teamId)
      expect(p.drafted?.overall).toBe(sel.overall)
    }
    // Anyone left is an ordinary free agent now.
    expect(s.players.filter((p) => cls.includes(p.id) && !p.teamId).every((p) => !isProspect(s, p))).toBe(true)
  })

  it('Complete the Draft hands the rest of his selections to the GM (no passing)', () => {
    let s = withDraft('NFL-Style', 3)
    s = followGm(nextPhase(s, SUPPORTED))
    s = nextPhase(s, SUPPORTED)
    const pick = s.decisions.find((d) => d.refs.draftPick)
    if (!pick) return // the owner had no important selection with this seed
    expect(s.acquisition.offers[pick.id]!.some((o) => o.kind === 'draft')).toBe(true)
    s = resolveAcquisition(s, pick.id, null)
    expect(s.decisions.some((d) => d.refs.draftPick)).toBe(false)
    const made = s.acquisition.draft!.selections.find((x) => x.overall === Number(pick.refs.draftPick))!
    expect(made.teamId).toBe(s.userFranchiseId)
    expect(made.playerId).not.toBeNull()
  })

  it('brings the owner every one of his selections until the Draft ends; Delegated brings him none', () => {
    const atDraft = followGm(nextPhase(withDraft('NFL-Style', 3), SUPPORTED))
    let s = nextPhase(atDraft, SUPPORTED)
    let asked = 0
    for (let d = s.decisions.find((x) => x.refs.draftPick); d; d = s.decisions.find((x) => x.refs.draftPick)) {
      expect(d.refs.canSkip).toBe('yes')
      s = resolveAcquisition(s, d.id, String(d.refs.suggestedId))
      asked++
    }
    const mine = s.acquisition.draft!.selections.filter((x) => x.teamId === s.userFranchiseId)
    expect(asked).toBe(mine.length)
    expect(mine.every((x) => x.playerId)).toBe(true)
    const delegated = { ...atDraft, options: { ...atDraft.options, personnelInvolvement: { ...atDraft.options.personnelInvolvement, draft: 'delegated' as const } } }
    expect(nextPhase(delegated, SUPPORTED).decisions.some((x) => x.refs.draftPick)).toBe(false)
  })

  it('a brand-new league sets its first class aside where the rules have a Draft, and only there', () => {
    const fresh = (startYear: number) => createNewGame({ ...config(), startYear, leagueType: 'new' as const, cityId: getEra(startYear).cityIds[0]!, teamCount: 8, options: buildOptions('normal', getEra(startYear)) }, 42)
    const s = fresh(1983)
    const cls = s.players.filter((p) => isProspect(s, p))
    const places = 8 * Object.values(s.league.universe.roster).reduce((n, x) => n + (x ?? 0), 0)
    expect(cls.length / places).toBeGreaterThan(0.15)
    expect(cls.length / places).toBeLessThan(0.25)
    expect(Math.max(...cls.map((p) => 1983 - p.birthYear))).toBeLessThanOrEqual(26)
    // Enough players are left for every first roster.
    for (const [pos, n] of Object.entries(s.league.universe.roster)) expect(s.players.filter((p) => p.position === pos && !isProspect(s, p)).length).toBeGreaterThanOrEqual(8 * (n ?? 0))
    for (const year of [1890, 1920, 1933]) expect(fresh(year).players.some((p) => p.entryYear === year)).toBe(false)
  })

  it('has no Draft while the format is None: the rookie class signs in Free Agency', () => {
    let s = createStaffedGame(config('delegated'), 42)
    while (s.clock.leagueYear === 1890) s = followGm(nextPhase(s, SUPPORTED))
    expect(s.yearPlan!.phases.Draft.skipped).toBe(true)
    expect(s.players.filter((p) => p.entryYear === 1891).every((p) => !isProspect(s, p))).toBe(true)
  })
})

describe('trades (§7)', () => {
  const league = () => createStaffedGame(config(), 42)
  const withPickTrading = (s: GameState): GameState => {
    const completed = { ...s.events.completed, DRAFT: { occurrenceCount: 1, firstOccurrenceYear: 1890, lastOccurrenceYear: 1890 } }
    return { ...s, events: { ...s.events, completed }, rules: { ...s.rules, enacted: { ...s.rules.enacted, DRAFT_FORMAT: 'NFL-Style', DRAFT_ROUNDS: 3 } } }
  }

  it('values picks on a declining chart adapted to league size', () => {
    const s = league()
    expect(chartPoints(s, 1)).toBeGreaterThan(chartPoints(s, 3))
    // In a 6-team league the last first-round pick sits where the NFL's 32nd does.
    expect(chartPoints(s, 6)).toBeCloseTo(590, 0)
    const p = withPickTrading(s)
    const now = { year: 1890, round: 1, original: p.franchises[0]!.id }
    const later = { ...now, year: 1892 }
    expect(pickPoints(p, p.userFranchiseId, later)).toBeLessThan(pickPoints(p, p.userFranchiseId, { ...later, year: 1891 }))
  })

  it('moves players with their contracts unchanged, and picks to their new owner', () => {
    const s = withPickTrading(league())
    // The owner's own trades always make the news.
    const a = s.userFranchiseId
    const b = s.franchises.find((f) => f.id !== a)!.id
    const pa = roster(s, a)[0]!
    const pb = roster(s, b)[0]!
    const pick = { year: 1891, round: 1, original: b }
    const trade = { a: { teamId: a, players: [pa.id], picks: [] }, b: { teamId: b, players: [pb.id], picks: [pick] } }
    expect(tradeValid(s, trade)).toBe(true)
    const t = executeTrade(s, trade)
    expect(t.players.find((p) => p.id === pa.id)).toMatchObject({ teamId: b, contract: pa.contract })
    expect(t.players.find((p) => p.id === pb.id)).toMatchObject({ teamId: a, contract: pb.contract })
    expect(pickOwner(t, pick)).toBe(a)
    expect(t.acquisition.trades).toHaveLength(1)
    expect(t.events.news[0]!.id.startsWith('news-trade')).toBe(true)
    expect(t.events.news[0]!.expires! > s.clock.date).toBe(true)
    // The same trade can't be made twice.
    expect(tradeValid(t, trade)).toBe(false)
    // Without pick trading, picks can't move.
    expect(tradeValid(league(), trade)).toBe(false)
  })

  it('leaves a trade of two ordinary players between other clubs out of the news (Jeff, Dec 14)', () => {
    const s = league()
    const [a, b] = s.franchises.filter((f) => f.id !== s.userFranchiseId).map((f) => f.id) as [string, string]
    const last = (id: string) => roster(s, id).filter((p) => p.position === 'OL').sort((x, y) => footballCapability(x) - footballCapability(y))[0]!
    const t = executeTrade(s, { a: { teamId: a, players: [last(a).id], picks: [] }, b: { teamId: b, players: [last(b).id], picks: [] } })
    expect(t.acquisition.trades).toHaveLength(1)
    expect(t.events.news.length).toBe(s.events.news.length)
  })

  it('runs each trade window once and closes for the postseason', () => {
    const s = league()
    const once = tradeWindow(s, 'w')
    expect(tradeWindow(once, 'w')).toBe(once)
    expect(tradesOpen({ ...s, clock: { ...s.clock, phase: 'Playoffs' } })).toBe(false)
  })

  it("answers the owner's requests the same way each time, and executes only what he accepts", () => {
    const s = league()
    const mine = roster(s, s.userFranchiseId)
    for (const p of mine.slice(0, 3)) expect(exploreTradeOffers(s, p.id)).toEqual(exploreTradeOffers(s, p.id))
    const pos = mine[0]!.position
    expect(exploreUpgrades(s, pos)).toEqual(exploreUpgrades(s, pos))
    // His GM warns him off a long deal for an old player, but it's the owner's call (Jeff, Dec 28).
    const old = { ...mine[0]!, birthYear: 1890 - 45, contract: { ...mine[0]!.contract!, endYear: 1890 } }
    const aged = { ...s, players: s.players.map((p) => (p.id === old.id ? old : p)) }
    const offers = exploreExtension(aged, old.id).deals
    expect(offers.length).toBeGreaterThan(0)
    for (const d of offers) expect(d.kind === 'extend' && d.doubts!.length > 0).toBe(true)
    // An extension, when there is one, rewrites the contract from this season.
    const ext = { kind: 'extend' as const, playerId: mine[1]!.id, salary: 500, years: 3, net: 0 }
    const r = acceptDeal(s, ext)
    expect(r.ok).toBe(true)
    expect(r.state.players.find((p) => p.id === mine[1]!.id)!.contract).toMatchObject({ salary: 500, startYear: 1890, endYear: 1892 })
  })
})
