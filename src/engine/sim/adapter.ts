import { CLIMATE, KICKING_VIEW_SD, RETURNERS_COMPARED } from '@/data/sim'
import { getCity } from '@/data/cities'
import { TRAVEL_COST } from '@/data/technology'
import type { GameState } from '@/types/game'
import type { Player, PlayerAttributes, Position } from '@/types/people'
import { isAvailable } from '../league/availability'
import { isOnePlatoon } from '../league/positions'
import { tripMiles } from '../league/travel'
import { teamFullName } from '../league/teamNames'
import { estimateTickets } from '../finance/estimators'
import { lookRng, perceptionOf, viewFor } from '../scouting/perception'
import { ageThresholds } from '../talent/thresholds'
import { stageCapabilities } from './capability'
import { effectiveBaselines, ruleAdjustments } from '../rules/effects'
import { simRules } from './rules'
import type { GameInput, LeagueReference, SimCoach, SimPlayer, SimTeam, Weather } from './types'
import { STAND_IN_COACH } from '@/data/staff'
import { effective, tendencies, unitSkill } from '../staff/effects'
import { headCoachOf } from '../staff/staff'
import { roofClosed } from '../stadium/stadium'

// Builds engine inputs from a saved league without changing it (§1, §16: isolated copy, no
// writes). Selection inputs are the head coach's perceptions; actual attributes go along for
// execution only.

/**
 * PROVISIONAL travel burden (§14, T&I: transport innovations reduce travel fatigue): accumulated
 * fatigue per 100 miles before any transport innovation, scaled by the travel cost index
 * (346 then, about 91 in 2026), so a 2026 trip costs about a quarter of an 1890 one; capped once jets fly.
 */
const TRAVEL_FATIGUE_PER_100_MILES = 3
/**
 * Once jet airliners are in service (the JET innovation, 1958) a trip takes hours, not a day on the
 * rails, whatever it costs: the burden stops at this share of the rail-era rate (2026's 91 / 346).
 * Without the cap a 1966 trip (travel cost index ≈ 182) cost twice a 2026 one, and a 1966 home
 * team won by ≈ 7.8 points (Jeff, Dec 13: should be closer to 3–4).
 */
const JET_TRAVEL_SHARE = 0.27
const travelFatigue = (s: GameState, miles: number) => {
  const byCost = Math.min(1, (s.technology?.travelCostIndex ?? TRAVEL_COST.base) / TRAVEL_COST.base)
  return (miles / 100) * TRAVEL_FATIGUE_PER_100_MILES * (s.events?.completed?.JET ? Math.min(byCost, JET_TRAVEL_SHARE) : byCost)
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Coach's practice view of kicking: no perceived technical catalog exists, so this stable, skill-dependent read stands in. */
export function kickingView(s: GameState, teamId: string, p: Player, evaluation: number): number {
  const cap = stageCapabilities(p.attributes)
  const actual = (cap.kickPower + cap.kickAccuracy) / 2
  const sd = KICKING_VIEW_SD[0] + (KICKING_VIEW_SD[1] - KICKING_VIEW_SD[0]) * (evaluation / 100)
  return actual + lookRng(p.id, teamId, 'kicking', s.clock.leagueYear).normal(0, sd)
}

/**
 * The staff's contribution for one game (General Management & Coaching §5-§6): each unit's
 * Tactician and Disciplinarian from the HC and that unit's coordinator, the HC's own game
 * management, the combined Motivator, and play-selection tendencies that come from the coaches,
 * not the owner (Jeff, Dec 13: the owner hires a coach who matches his philosophy).
 */
export function simCoach(s: GameState, teamId: string): SimCoach {
  const hc = headCoachOf(s, teamId)
  const t = tendencies(s, teamId)
  return {
    tactician: { offense: unitSkill(s, teamId, 'tactician', 'offense'), defense: unitSkill(s, teamId, 'tactician', 'defense') },
    gameManagement: hc ? effective(hc, 'tactician', 'offense') : STAND_IN_COACH,
    disciplinarian: { offense: unitSkill(s, teamId, 'disciplinarian', 'offense'), defense: unitSkill(s, teamId, 'disciplinarian', 'defense') },
    motivator: unitSkill(s, teamId, 'motivator', null),
    evaluation: unitSkill(s, teamId, 'evaluation', null),
    passTendency: t.pass,
    defendPassTendency: t.defendPass,
  }
}

function simTeam(s: GameState, teamId: string, date: string, travelMiles: number, fresh = false): SimTeam {
  const f = s.franchises.find((t) => t.id === teamId)
  if (!f) throw new Error(`Unknown franchise ${teamId}`)
  const coach = simCoach(s, teamId)
  const evaluation = coach.evaluation
  const views = { ...s.scouting.views[teamId] }
  const players: SimPlayer[] = s.players
    .filter((p) => p.teamId === teamId && isAvailable(p, date))
    .map((p) => {
      const v = viewFor(s, views, teamId, p, true)
      const perc = perceptionOf(v, 'coach')
      return {
        id: p.id, name: `${p.firstName} ${p.lastName}`, position: p.position, secondaryPosition: p.secondaryPosition,
        age: s.clock.leagueYear - p.birthYear, attributes: p.attributes, character: p.character, fame: p.fame,
        perceived: { pass: perc.pass, run: perc.run }, perceivedKicking: kickingView(s, teamId, p, evaluation),
        declineAge: ageThresholds(s, p.position).decline, medicalDurability: v.durability, fatigue: clamp((fresh ? 0 : (p.fatigue ?? 0)) + travelFatigue(s, travelMiles), 0, 100), impairment: 0,
      }
    })
  return {
    id: f.id, name: teamFullName(f), abbreviation: f.abbreviation, players,
    coach,
  }
}

/**
 * Two hypothetical medium teams for the test harness (Jeff, Dec 12): every depth-chart slot is the
 * league average of the players in that slot (each team's starting QB averaged together, its
 * backup QBs together, and so on, in the coach's order). Roster size per position is the league
 * average, the coach and the passing priority are league averages too. Ids and names say which
 * slot a player fills ("avg-home-QB1").
 */
export function averageTeams(s: GameState, date: string): [SimTeam, SimTeam] {
  const real = s.franchises.map((f) => simTeam(s, f.id, date, 0, true))
  const order = (p: SimPlayer) => (p.position === 'K' || p.position === 'P' ? p.perceivedKicking : (p.perceived.pass + p.perceived.run) / 2)
  const avg = (xs: number[]) => (xs.length ? xs.reduce((t, x) => t + x, 0) / xs.length : 0)
  const positions = [...new Set(real.flatMap((t) => t.players.map((p) => p.position)))] as Position[]
  const slots: Omit<SimPlayer, 'id' | 'name'>[] = []
  const labels: string[] = []
  for (const pos of positions) {
    const depth = real.map((t) => t.players.filter((p) => p.position === pos).sort((a, b) => order(b) - order(a)))
    const count = Math.round(avg(depth.map((d) => d.length)))
    for (let k = 0; k < count; k++) {
      const group = depth.map((d) => d[k]).filter((p): p is SimPlayer => !!p)
      if (!group.length) continue
      const attributes = Object.fromEntries(Object.keys(group[0]!.attributes).map((key) => [key, avg(group.map((p) => p.attributes[key as keyof PlayerAttributes]))])) as unknown as PlayerAttributes
      const secondaries = group.map((p) => p.secondaryPosition)
      const secondary = secondaries.sort((a, b) => secondaries.filter((x) => x === b).length - secondaries.filter((x) => x === a).length)[0] ?? null
      slots.push({
        position: pos, secondaryPosition: secondary, age: Math.round(avg(group.map((p) => p.age))), attributes,
        character: avg(group.map((p) => p.character)), fame: avg(group.map((p) => p.fame)),
        perceived: { pass: avg(group.map((p) => p.perceived.pass)), run: avg(group.map((p) => p.perceived.run)) },
        perceivedKicking: avg(group.map((p) => p.perceivedKicking)), medicalDurability: avg(group.map((p) => p.medicalDurability)),
        declineAge: Math.round(avg(group.map((p) => p.declineAge))), fatigue: 0, impairment: 0,
      })
      labels.push(`${pos}${k + 1}`)
    }
  }
  const mean = (f: (c: SimCoach) => number) => avg(real.map((t) => f(t.coach)))
  const coach: SimCoach = {
    tactician: { offense: mean((c) => c.tactician.offense), defense: mean((c) => c.tactician.defense) },
    gameManagement: mean((c) => c.gameManagement),
    disciplinarian: { offense: mean((c) => c.disciplinarian.offense), defense: mean((c) => c.disciplinarian.defense) },
    motivator: mean((c) => c.motivator), evaluation: mean((c) => c.evaluation),
    passTendency: mean((c) => c.passTendency), defendPassTendency: mean((c) => c.defendPassTendency),
  }
  const team = (side: 'home' | 'away', abbreviation: string): SimTeam => ({
    id: `avg-${side}`, name: `Average (${side})`, abbreviation, coach,
    players: slots.map((p, i) => ({ ...p, id: `avg-${side}-${labels[i]}`, name: `Average ${labels[i]}` })),
  })
  return [team('home', 'AVH'), team('away', 'AVA')]
}

/** Every game of a week asks for the same league's levels. */
const references = new WeakMap<GameState, LeagueReference>()

/** League-wide reference levels, so "average" kicks, fumbles and returns match the baselines. */
export function leagueReference(s: GameState): LeagueReference {
  let r = references.get(s)
  if (!r) references.set(s, (r = leagueReferenceOf(s)))
  return r
}

function leagueReferenceOf(s: GameState): LeagueReference {
  const rostered = s.players.filter((p) => p.teamId)
  const avg = (xs: number[]) => (xs.length ? xs.reduce((t, x) => t + x, 0) / xs.length : 30)
  const caps = new Map(rostered.map((p) => [p.id, stageCapabilities(p.attributes)]))
  // Each team's place kicker: its K when it has one (the punter doesn't place-kick), else its best
  // kicking player, so "average" kicks are the ones league kickers actually attempt.
  const bestKickers = s.franchises.map((f) => {
    const all = rostered.filter((p) => p.teamId === f.id)
    const specialists = all.filter((p) => p.position === 'K')
    const mine = specialists.length ? specialists : all.filter((p) => p.position !== 'P')
    return mine.reduce((best, p) => {
      const c = caps.get(p.id)!
      return (c.kickPower + c.kickAccuracy) / 2 > (best ? (caps.get(best.id)!.kickPower + caps.get(best.id)!.kickAccuracy) / 2 : -1) ? p : best
    }, null as Player | null)
  }).filter((p): p is Player => !!p)
  const backs = rostered.filter((p) => p.position === 'RB' || p.position === 'WR')
  // The men who really return kicks: under two platoons each club's few best, not its average back,
  // or every returner is above "average" and every return too long (Jeff, Dec 31).
  const returners = isOnePlatoon(s) ? backs : s.franchises.flatMap((f) =>
    rostered.filter((p) => p.teamId === f.id && (p.position === 'RB' || p.position === 'WR' || p.position === 'DB'))
      .sort((a, b) => caps.get(b.id)!.returner - caps.get(a.id)!.returner).slice(0, RETURNERS_COMPARED))
  return {
    kickPower: avg(bestKickers.map((p) => caps.get(p.id)!.kickPower)),
    kickAccuracy: avg(bestKickers.map((p) => caps.get(p.id)!.kickAccuracy)),
    security: avg(backs.map((p) => caps.get(p.id)!.security)),
    returner: avg(returners.map((p) => caps.get(p.id)!.returner)),
    discipline: avg(rostered.map((p) => p.attributes.discipline)),
    tackle: avg(rostered.map((p) => caps.get(p.id)!.tackle)),
  }
}

/** Temporary weather generator from the home city's climate and the date (Jeff, Dec 11). */
export function gameWeather(s: GameState, homeId: string, date: string, seed: number): Weather {
  const f = s.franchises.find((t) => t.id === homeId)
  const roof = s.finances[homeId]?.stadium.roof ?? 'outdoor'
  const indoors: Weather = { temperature: 72, precipitation: 'none', windMph: 0, humidity: 0.5, indoors: true }
  // A dome means no weather at all.
  if (roof === 'enclosed') return indoors
  const climate = CLIMATE[(f && s.world.cities[f.cityId]?.climateType) || 'temperateContinental']
  const month = Math.max(0, Math.min(11, Number(date.slice(5, 7)) - 1))
  const rng = lookRng('weather', seed)
  const temperature = Math.round(rng.normal(climate.temp[month]!, 8))
  const wet = rng.next() < climate.precip[month]!
  const precipitation: Weather['precipitation'] = !wet ? 'none' : temperature <= 32 ? 'snow' : rng.next() < 0.25 ? 'heavyRain' : 'rain'
  // A retractable roof closes for rain, snow or cold (Stadium review decision 3).
  if (roofClosed(roof, { precipitation, temperature })) return indoors
  return { temperature, precipitation, windMph: Math.max(0, Math.round(rng.normal(climate.windMean, 5))), humidity: climate.humidity, indoors: false }
}

export interface MatchupOptions {
  homeId: string
  awayId: string
  seed: number
  /** ISO date; defaults to mid-October of the league year. */
  date?: string
  gameId?: string
  neutralSite?: boolean
  elimination?: boolean
  importance?: number
  detailed?: boolean
  /** Ignore accumulated fatigue (test harness: independent games reset condition). */
  freshCondition?: boolean
}

/** Engine input for one game between two franchises of a saved league. Pure: never changes `s`. */
export function buildGameInput(s: GameState, o: MatchupOptions): GameInput {
  const date = o.date ?? `${s.clock.leagueYear}-10-15`
  const homeF = s.franchises.find((t) => t.id === o.homeId)
  const awayF = s.franchises.find((t) => t.id === o.awayId)
  if (!homeF || !awayF) throw new Error('Unknown franchise')
  for (const f of [homeF, awayF]) if (!s.players.some((p) => p.teamId === f.id)) throw new Error(`${teamFullName(f)} has no players signed yet`)
  const miles = o.neutralSite ? 0 : tripMiles(s, homeF.cityId, awayF.cityId)
  const fin = s.finances[o.homeId]
  const tickets = fin ? estimateTickets(s, o.homeId, fin, fin.policies.ticketPricing) : null
  return {
    gameId: o.gameId ?? `${s.clock.leagueYear}-${o.homeId}-${o.awayId}-${o.seed}`,
    date,
    home: simTeam(s, o.homeId, date, 0, o.freshCondition),
    away: simTeam(s, o.awayId, date, miles, o.freshCondition),
    neutralSite: o.neutralSite ?? false,
    rules: simRules(s),
    baselines: effectiveBaselines(s),
    adjustments: ruleAdjustments(s),
    reference: leagueReference(s),
    weather: gameWeather(s, o.homeId, date, o.seed),
    // A neutral championship site is assumed to be grass.
    surface: o.neutralSite ? 'grass' : (fin?.stadium.surface ?? 'grass'),
    attendance: tickets?.attendance ?? 0,
    capacity: tickets?.capacity ?? 0,
    homeShare: o.neutralSite ? 0.5 : 0.85,
    careerAttractiveness: s.talent.measures.careerAttractiveness,
    importance: o.importance ?? 0.5,
    elimination: o.elimination ?? false,
    ownerTeamId: s.userFranchiseId,
    seed: o.seed,
    detailed: o.detailed,
  }
}
