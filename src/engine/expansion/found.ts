import { getCity } from '@/data/cities'
import { CANDIDATES, CAPITAL, FUTURE } from '@/data/expansion'
import { TEAM_COLORS } from '@/data/teamNames'
import type { ExpansionState } from '@/types/acquisition'
import type { NewsItem } from '@/types/events'
import type { FranchiseFinances } from '@/types/finance'
import type { Franchise, GameState } from '@/types/game'
import { acquisitionFor } from '../acquisition/contracts'
import { phaseKey } from '../events/engine'
import { estimateYear } from '../finance/estimators'
import { sum } from '../finance/ledger'
import { refreshShares } from '../finance/league/yearStart'
import { generateOpportunities } from '../finance/media'
import { assetValue, franchiseValueOf } from '../finance/valuation'
import { foundFranchise } from '../finance/yearStart'
import { alignmentStructure, realign } from '../league/alignment'
import { aiTeamSettings } from '../league/defaults'
import { leagueAverageSettings } from '../league/teamSettings'
import { pickMascots, pickTeamColors, teamColorsOf, teamFullName, uniqueAbbreviation } from '../league/teamNames'
import { coachRolesFor } from '../league/universe/roles'
import { makeCoach, makeGm } from '../league/universe/people'
import { moveVenues } from '../relocation/move'
import { arrivalFans } from '../relocation/outlook'
import { openScouting } from '../scouting/yearSteps'
import { aiHire } from '../staff/hiring'
import { payForStadium } from '../stadium/loans'
import { createRng } from '../util/rng'
import { validateFans } from '../world/popularity'
import { cityBlocked, cityCase, cityList, draftSize, expansionBlocked, mostClubs, pullBack, withPlanned, type CityCase, type RosterPlan } from './plan'
import { dropBids } from './bids'
import { askForList } from './protect'

// New clubs join the league (Jeff, Dec 31). Each has an AI owner who pays the league its fee out of
// his own pocket, starts it with money to run on and whatever the city puts in, names it, finds it a
// home and hires its staff. Its players come later: the Expansion Draft, Free Agency and the Draft.

export interface ExpansionPlan extends RosterPlan {
  cityIds: string[]
}

/** The clubs planned so far, each judged with the ones before it in place. */
export function plannedCases(s: GameState, cityIds: string[]): CityCase[] {
  return cityIds.map((id, i) => cityCase(withPlanned(s, cityIds.slice(0, i)), id))
}

export function planBlocked(s: GameState, plan: ExpansionPlan): string | null {
  const no = expansionBlocked(s)
  if (no) return no
  if (!plan.cityIds.length || plan.cityIds.length > mostClubs(s)) return 'Pick a city for every new club.'
  for (let i = 0; i < plan.cityIds.length; i++) {
    const at = withPlanned(s, plan.cityIds.slice(0, i))
    const why = cityBlocked(at, cityCase(at, plan.cityIds[i]!))
    if (why) return why
  }
  return null
}

const middle = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0

/** People looking for work in football: enough that the new clubs' jobs don't strip the others of theirs. */
function addCandidates(s: GameState, clubs: number): GameState {
  const rng = createRng(s.rngState)
  const year = s.clock.leagueYear
  let next = s.nextEntityId
  const coaches = [...s.coaches]
  const gms = [...s.gms]
  for (let i = clubs * coachRolesFor(s).length * CANDIDATES.perCoachJob; i > 0; i--) coaches.push(makeCoach({ id: `c-${next++}`, year, teamId: null, founding: true, rng }))
  if (s.league.universe.hasGms) for (let i = clubs * CANDIDATES.gms; i > 0; i--) gms.push(makeGm({ id: `g-${next++}`, year, teamId: null, founding: true, rng }))
  return { ...s, coaches, gms, nextEntityId: next, rngState: rng.state() }
}

export function expandLeague(start: GameState, plan: ExpansionPlan): GameState {
  if (planBlocked(start, plan)) return start
  const year = start.clock.leagueYear
  const cases = plannedCases(start, plan.cityIds)
  const n = cases.length
  let s = addCandidates(start, n)
  const rng = createRng(s.rngState)

  // Who they are.
  const mascots = pickMascots(n, [...s.franchises, ...s.foldedFranchises].map((f) => f.mascot).filter(Boolean), rng)
  const colors = pickTeamColors(n, s.franchises.map((f) => teamColorsOf(f).primary.toLowerCase()), rng)
  const taken = s.franchises.map((f) => f.abbreviation)
  const norm = leagueAverageSettings(s)
  let id = s.nextEntityId
  const clubs = cases.map((c, i): Franchise => {
    const city = getCity(c.there.cityId)
    const mascot = mascots[i]!
    const abbreviation = uniqueAbbreviation(city, mascot, taken)
    taken.push(abbreviation)
    const settings = aiTeamSettings(norm, rng)
    return {
      id: `t${id++}`, cityId: c.there.cityId, name: city.name, mascot, abbreviation, colors: colors[i] ?? TEAM_COLORS[i]!, foundedYear: year, foldedYear: null,
      joined: { year, fee: c.fee, assistance: c.assistance, stayUntil: year + c.stay },
      settings: { ...settings, winNowVsFuture: Math.min(100, settings.winNowVsFuture + FUTURE) },
      seasons: [],
      fans: { ...arrivalFans(c.there.place), national: { casualFanPct: 0, dieHardFanPct: 0 } },
    }
  })
  const valid = validateFans(s.world, [...s.franchises, ...clubs])
  s = { ...s, franchises: valid.teams, world: valid.world, nextEntityId: id }

  // Their money: a share of what it costs to run a club for a year, and the city's help.
  const running = middle(start.franchises.map((f) => { const e = estimateYear(start, f.id); return e ? sum(e.expenses) : 0 }))
  const finances = { ...s.finances }
  clubs.forEach((club, i) => {
    const c = cases[i]!
    const base = foundFranchise(s, club, rng)
    const capital = Math.round((CAPITAL * running * rng.bell(100, 20, 60, 150)) / 100) + c.assistance
    const venues = moveVenues(s, club, club.cityId, c.there.crowd)
    const grand = base.owner === 'bigSpender' || base.owner === 'reckless'
    const venue = (grand && venues.find((v) => v.cost > 0 && v.cost <= capital * 1.5)) || venues.find((v) => !v.cost) || venues[0]!
    const { stadiumLoans: _none, ...rest } = base
    const opened: FranchiseFinances = { ...rest, cash: capital, beginningCash: capital, capitalInvestments: 0 }
    const housed: FranchiseFinances = { ...(venue.cost ? payForStadium(s, opened, venue.cost) : opened), stadium: venue.stadium }
    const debt = (housed.stadiumLoans ?? []).reduce((t, l) => t + l.balance, 0)
    finances[club.id] = { ...housed, franchiseValue: Math.max(franchiseValueOf(assetValue(s, housed.stadium), housed.cash, debt), 0) }
  })
  s = { ...s, finances }
  for (const club of clubs) {
    const fin = s.finances[club.id]!
    s = { ...s, finances: { ...s.finances, [club.id]: { ...fin, media: { agreements: [], opportunities: generateOpportunities(s, club.id, fin, rng) } } } }
  }

  // The league's: the fees go into this year's books and reach the clubs with the rest of the league's money.
  const fees = cases.reduce((t, c) => t + c.fee, 0)
  const lf = s.leagueFinances
  if (lf) s = { ...s, leagueFinances: { ...lf, cash: lf.cash + fees, actual: { ...lf.actual, revenue: { ...lf.actual.revenue, expansionFees: lf.actual.revenue.expansionFees + fees } } } }
  s = refreshShares({ ...s, rngState: rng.state(), league: { ...s.league, alignment: realign(s.league.alignment, s.franchises, alignmentStructure(s.league.alignment)) } })

  s = openScouting(aiHire(s), clubs.map((c) => c.id))

  const expansion: ExpansionState = {
    year, teamIds: clubs.map((c) => c.id), draft: plan.draft ? { protect: plan.protect, more: pullBack(start), ...draftSize(start, n, plan.protect) } : null,
    rookies: plan.rookies, extraPicks: plan.extraPicks, protected: null, selections: [], done: false,
  }
  s = { ...s, acquisition: { ...acquisitionFor(s), expansion } }
  s = { ...s, events: { ...s.events, news: [joinNews(s, clubs), ...s.events.news] } }
  return askForList(dropBids(s))
}

function joinNews(s: GameState, clubs: Franchise[]): NewsItem {
  const year = s.clock.leagueYear
  return {
    id: `news-expansion-${year}`,
    headline: `${s.league.name} Grows to ${s.franchises.length} Clubs`,
    description: `${cityList(clubs.map((c) => c.cityId))} ${clubs.length === 1 ? 'gets a club' : 'get clubs'} this season. ${clubs.map((c) => `The ${teamFullName(c)} will play at ${s.finances[c.id]!.stadium.name}.`).join(' ')}`,
    category: 'league', year, phase: s.clock.phase, date: s.clock.date, display: 'breaking', presentedIn: phaseKey(year, s.clock.phase), relevance: 95,
  }
}
