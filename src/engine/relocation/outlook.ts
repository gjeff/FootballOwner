import { getCity } from '@/data/cities'
import { BASE, MEDIA_CATEGORIES } from '@/data/finance'
import { METRO_SIZE_BARRIER } from '@/data/popularity'
import { LONG_TRIPS, MOVE_FANS, SETTLED_CLUB as S, SETTLING } from '@/data/relocation'
import { MAX_CAPACITY, NEW_VENUE, RENTED_UPKEEP_SHARE } from '@/data/stadium'
import type { GameState } from '@/types/game'
import type { FranchiseDemographics } from '@/types/world'
import { distanceMiles } from '../league/geo'
import { hasInnovation } from '../events/innovations'
import { awayGames, economyDemand, homeGames } from '../finance/estimators'
import { eraOverhead, nominal, spendingFactor } from '../finance/economy'
import { typicalLocalAmountIn } from '../finance/media'
import { exclusiveCategories } from '../finance/league/media'
import { ruleAdjustments } from '../rules/effects'
import { rentFor } from '../stadium/stadium'
import { attendancePropensity, teamMph, travelCostIndexFor } from '../technology/transport'
import { interpolate } from '../util/interpolate'
import { areaPull, cityGeo } from '../world/fans'
import { arrivedIn } from '../league/arrival'
import { roomIn } from '../world/room'
import { placeOf, type Place } from './places'

// What a city is worth to a club (Jeff, Dec 31): the crowds, money and travel an ordinary club would
// have there once it had settled in. The same yardstick for every city, the club's own included, so
// a badly run club doesn't make its town look bad. Built from the numbers the game itself uses for
// crowds, prices and travel.

export interface Prospect {
  cityId: string
  place: Place
  /** Average crowd a settled club would draw. */
  crowd: number
  revenue: number
  tickets: number
  media: number
  travel: number
  /** Rent, upkeep and marketing. */
  running: number
  /** Hours on the road to an average away game, one way. */
  hours: number
  /** Share of the city's worth lost to journeys that long. */
  roadLoss: number
  /** How much of the place other clubs leave for this one, 0 to 1, and whether one is right on top of it. */
  room: number
  tooClose: boolean
  /** A year's gain: revenue less travel and running costs, after the wear of long journeys. */
  worth: number
  /** Average crowd in the first season, before the town takes to the club. */
  newCrowd: number
}

/** Fans of one club around a city, by level, as shares of the people there. */
type Local = Pick<FranchiseDemographics, 'metro' | 'market'>

/** League fans as a share of football fans near clubs of three seasons or more; never below the usual. */
export function leagueShares(s: GameState): { metro: number; market: number } {
  const clubs = s.franchises.filter((f) => f.seasons.length >= 3 || f.establishedYear !== undefined)
  const mean = (level: 'metro' | 'market') => {
    let league = 0
    let football = 0
    for (const f of clubs) {
      const c = cityGeo(s.world, f.cityId)
      for (const k of level === 'metro' ? [c.metro] : c.market) {
        const g = s.world.counties[k]?.group
        if (!g) continue
        league += g.population * g.leagueFanPct
        football += g.population * g.footballFanPct
      }
    }
    return football > 0 ? league / football : 0
  }
  return { metro: Math.min(0.9, Math.max(S.leagueShare.metro, mean('metro'))), market: Math.min(0.9, Math.max(S.leagueShare.market, mean('market'))) }
}

/** An ordinary club's fans in a city once settled, sharing it with whoever is there. */
export function settledFans(s: GameState, place: Place, shares: { metro: number; market: number }): Local {
  const c = cityGeo(s.world, place.cityId)
  const rivals = place.inMarket.length
  const inTown = 1 / (place.here.length + 1) / (1 + S.rivalMetro * rivals)
  const around = areaPull(s.world, place.cityId, 0) / (1 + place.here.length + S.rivalMarket * rivals)
  const football = (keys: string[]) => {
    let fans = 0
    let people = 0
    for (const k of keys) {
      const g = s.world.counties[k]?.group
      if (!g) continue
      people += g.population
      fans += g.population * g.footballFanPct
    }
    return people > 0 ? fans / people : 0
  }
  const metro = football([c.metro]) * shares.metro * inTown
  const market = football(c.market) * shares.market * around
  return {
    metro: { casualFanPct: S.metro.casual * metro, dieHardFanPct: S.metro.dieHard * metro },
    market: { casualFanPct: S.market.casual * market, dieHardFanPct: S.market.dieHard * market },
  }
}

/** People who would come to an ordinary home game, from the city and its market (as baseGameDemand, for a club that isn't there). */
export function localDemand(s: GameState, cityId: string, fans: Local, shares: { metro: number; market: number } | null, area: number, warmth = 1): number {
  const p = attendancePropensity(s)
  const c = cityGeo(s.world, cityId)
  let demand = 0
  for (const level of ['metro', 'market'] as const) {
    const u = p.unaffiliated[level]
    const f = p.franchise[level]
    const own = fans[level]
    for (const k of level === 'metro' ? [c.metro] : c.market) {
      const g = s.world.counties[k]?.group
      if (!g) continue
      const barrier = level === 'metro' ? (1 + g.population / METRO_SIZE_BARRIER.reference) ** -METRO_SIZE_BARRIER.exponent : 1
      const league = shares ? Math.max(g.leagueFanPct, g.footballFanPct * shares[level]) : g.leagueFanPct
      const share =
        warmth * (level === 'market' ? area : 1) * ((1 - g.sportsFanPct) * u.nonSports + (g.sportsFanPct - g.footballFanPct) * u.sports + (g.footballFanPct - league) * u.football +
          Math.max(0, league - own.casualFanPct - own.dieHardFanPct) * u.league) +
        own.casualFanPct * f.casual + own.dieHardFanPct * f.dieHard
      demand += g.population * share * barrier
    }
  }
  return demand * economyDemand(s) * ruleAdjustments(s).attendance
}

/** What a year in this city would bring an ordinary, settled club. `leaving` is the club that would move, so it doesn't compete with itself. */
export function prospectOf(s: GameState, cityId: string, leaving?: string, shares = leagueShares(s)): Prospect {
  const year = s.clock.leagueYear
  const place = placeOf(s, cityId, leaving)
  const ahead = Math.min(S.aheadLimits[1], Math.max(S.aheadLimits[0], 1 + S.ahead * place.market.pct))
  const max = interpolate(MAX_CAPACITY, year)
  const area = areaPull(s.world, cityId, place.here.length + place.inMarket.length)
  // The club's own home is its own, unless it has only just moved in between others.
  const team = s.franchises.find((f) => f.id === leaving)
  const { room, tooClose } = team?.cityId === cityId && arrivedIn(team) === undefined ? { room: 1, tooClose: false } : roomIn(s, cityId, leaving)
  const demand = localDemand(s, cityId, settledFans(s, place, shares), shares, area) * ahead * room
  const crowd = Math.min(demand, max)
  const spending = spendingFactor(s, place.strength)
  const games = homeGames(s)
  const tickets = crowd * games * nominal(s, year, BASE.ticketPrice, spending)
  const concessions = crowd * games * nominal(s, year, BASE.otherRevenuePerFan, spending)
  const taken = exclusiveCategories(s.leagueFinances, year)
  const media = MEDIA_CATEGORIES.filter((d) => hasInnovation(s, d.innovation) && !taken.has(d.id)).reduce((t, d) => t + Math.max(0, typicalLocalAmountIn(s, cityId, d)), 0) * S.media * ahead * room / (1 + place.here.length * 0.5)
  const revenue = tickets + concessions + media
  const seats = Math.min(max, Math.max(1_000, crowd * S.seats))
  const running =
    rentFor(s, year, seats, NEW_VENUE.rentalQuality) +
    seats * nominal(s, year, BASE.facilitiesPerSeat, eraOverhead(year)) * RENTED_UPKEEP_SHARE +
    nominal(s, year, BASE.marketingPerResident * place.city.now, spending)
  const travel = awayGames(s) * place.toLeague * 2 * nominal(s, year, BASE.travelPerMile, travelCostIndexFor(s.technology, year) / 100)
  const hours = place.toLeague / teamMph(s)
  const roadLoss = Math.min(LONG_TRIPS.most, Math.max(0, ((hours - LONG_TRIPS.hours) / 24) * LONG_TRIPS.perDay))
  const arriving = localDemand(s, cityId, arrivalFans(place), null, area, SETTLING.start) * room
  return {
    cityId, place, crowd: Math.round(crowd), revenue, tickets, media, travel, running, hours, roadLoss, room, tooClose,
    worth: revenue * (1 - roadLoss) - travel - running,
    newCrowd: Math.round(Math.min(max, arriving)),
  }
}

/** The few who take to a club the day it arrives. */
export function arrivalFans(place: Place): Local {
  const people = place.market.now - place.city.now
  const around = people > 0 ? (place.football.market - place.football.city) / people : 0
  const W = MOVE_FANS.welcome
  return {
    metro: { casualFanPct: W.metro.casual * place.football.cityPct, dieHardFanPct: W.metro.dieHard * place.football.cityPct },
    market: { casualFanPct: W.market.casual * around, dieHardFanPct: W.market.dieHard * around },
  }
}

export const milesBetween = (a: string, b: string) => distanceMiles(getCity(a), getCity(b))
