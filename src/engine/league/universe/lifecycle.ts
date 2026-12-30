import { NATURAL_RETIREMENT, STAFF } from '@/data/talent'
import { RESERVE_SITOUT_SEASONS } from '@/data/acquisition'
import type { GameState } from '@/types/game'
import type { Coach, Gm, Player, RetiredPerson, Staff, StaffRole } from '@/types/people'
import { updateTalentRecord } from '@/engine/talent/background'
import { ageThresholds, staffDeclineAge, talentEffects } from '@/engine/talent/thresholds'
import { createRng, type Rng } from '../../util/rng'
import { activeUnavailability, isActive, today } from '../availability'
import { developCoach, developGm, developPlayer } from './development'
import { developmentCoaching, disciplineGrowth } from '../../staff/effects'
import { fireEvent } from '../../events/engine'
import { footballCapability } from './ratings'

// End of League Year people processing (Talent Pool §26.1, §27), still in the year just
// played. Ages are for next year: age is derived from birthYear, so aging itself is automatic.

/** Natural retirement chance by years past his Decline Age (§17.6, §17.7). */
function naturalChance(offset: number): number {
  const N = NATURAL_RETIREMENT
  const i = Math.floor(offset) - N.fromOffset
  if (i < 0) return N.before
  if (i < N.table.length) return N.table[i]!
  return Math.min(N.cap, N.table[N.table.length - 1]! + N.beyond * (i - N.table.length + 1))
}

/** Voluntary retirement (§17.5): the natural chance, made likelier by circumstances. */
function retirementChance(s: GameState, p: Player, age: number, decline: number, injuryJudgedSeparately: boolean): number {
  const N = NATURAL_RETIREMENT
  let chance = naturalChance(age - decline)
  if (p.happiness < N.unhappy.below) chance *= N.unhappy.multiplier
  if (!injuryJudgedSeparately && activeUnavailability(p, today(s)).some((u) => u.type === 'INJURY')) chance *= N.injured
  chance *= (50 / Math.max(1, s.talent.measures.careerAttractiveness)) ** N.attractivenessExponent
  return Math.min(N.cap, chance)
}

const retiredRecord = (p: Player | Staff, kind: RetiredPerson['kind'], year: number, extra: Partial<RetiredPerson>): RetiredPerson => ({
  id: p.id, kind, firstName: p.firstName, lastName: p.lastName, birthYear: p.birthYear, retiredYear: year, seasons: p.seasons, ...('look' in p && p.look ? { look: p.look } : {}), ...extra,
})

/**
 * Players (§26.1): count the season; remove unsuccessful candidates, and former professionals
 * who spent the whole year without a job; develop and age everyone else; then voluntary
 * retirement. A player under contract who never played (injured, suspended, striking) stays.
 */
function closePlayerYear(s: GameState, rng: Rng) {
  const year = s.clock.leagueYear
  const effects = talentEffects(s)
  const leagueSupport = s.franchises.length ? s.franchises.reduce((t, f) => t + f.settings.coachingSupportBudget, 0) / s.franchises.length : 50
  const contracted = s.players.filter((p) => p.teamId)
  const averageActive = contracted.length ? contracted.reduce((t, p) => t + footballCapability(p), 0) / contracted.length : 0

  const active: Player[] = []
  const retired: RetiredPerson[] = []
  // Expired injury records are dropped at year end (after this year's injury retirements are judged).
  const at = today(s)
  for (const original of s.players) {
    const played = original.lastContractYear === year
    const p = played ? { ...original, seasons: original.seasons + 1 } : original
    // A player sitting out under reserve rights waits, up to RESERVE_SITOUT_SEASONS without playing (Jeff, Dec 13).
    const sittingOut = !p.teamId && !!p.reservedBy && year - (p.lastContractYear ?? year) < RESERVE_SITOUT_SEASONS
    if (!p.teamId && !played && !sittingOut) {
      // Unsuccessful candidates leave no record (§18.3); a former professional retires involuntarily.
      if (p.seasons > 0) retired.push(retiredRecord(p, 'player', year, { position: p.position, reason: 'involuntary' }))
      continue
    }
    const age = year + 1 - p.birthYear
    const th = ageThresholds(s, p.position, effects)
    // Professional coaching helps development; without a franchise there's none (§16.5). The
    // staff's Development and the Coaching Support Budget, and a little Discipline from the
    // staff's Disciplinarian (General Management & Coaching §5.2, §5.5).
    const coaching = developmentCoaching(s, p.teamId, p.position, leagueSupport)
    const grown = developPlayer(p, age, th, coaching, rng, p.campYear === year)
    const extra = disciplineGrowth(s, p.teamId, p.position)
    const step = rng.next() < Math.abs(extra) % 1 ? Math.sign(extra) : 0
    const discipline = Math.min(100, Math.max(1, grown.attributes.discipline + Math.trunc(extra) + step))
    const developed = { ...grown, attributes: { ...grown.attributes, discipline }, unavailability: p.unavailability.filter((u) => u.type !== 'INJURY' || isActive(u, at)) }
    // Serious and major injuries this year: the chance he retires rather than come back (Simulation Engine §6; forced-retirement trial).
    const injuryRisk = Math.max(0, ...p.unavailability.filter((u) => u.type === 'INJURY' && u.startDate.startsWith(String(year))).map((u) => u.retirementRisk ?? 0))
    if (injuryRisk > 0 && rng.next() < injuryRisk) {
      retired.push(retiredRecord(developed, 'player', year, { position: p.position, reason: 'injury' }))
    } else if (rng.next() < retirementChance(s, developed, age, th.decline, injuryRisk > 0)) {
      retired.push(retiredRecord(developed, 'player', year, { position: p.position, reason: 'voluntary' }))
    } else {
      active.push(developed)
    }
  }
  const ages = retired.map((r) => year + 1 - r.birthYear)
  const stats = {
    averageActive: Math.round(averageActive * 10) / 10,
    playerRetirements: retired.length,
    averageRetirementAge: ages.length ? Math.round((ages.reduce((a, b) => a + b, 0) / ages.length) * 10) / 10 : 0,
  }
  return { active, retired, stats }
}

/** Voluntary retirement for staff (§25.3): rare when young, likelier with age, less so while employed. */
function staffRetirementChance(age: number, decline: number, employed: boolean): number {
  const R = STAFF.retirement
  const start = decline - 15
  const base = age <= start ? R.young
    : age <= decline ? R.young + ((R.atDecline - R.young) * (age - start)) / 15
    : R.atDecline + R.perYear * (age - decline)
  return Math.min(R.cap, base * (employed ? R.employed : 1))
}

/** Coaches and GMs (§27): count the year, develop, then voluntary and automatic retirement (§25.4). */
function closeStaffYear<T extends Coach | Gm>(s: GameState, people: T[], kind: 'coach' | 'gm', develop: (p: T, age: number, decline: number) => T, rng: Rng) {
  const year = s.clock.leagueYear
  const decline = staffDeclineAge(year + 1)
  const active: T[] = []
  const retired: RetiredPerson[] = []
  for (const original of people) {
    const employed = !!original.teamId
    // The named season is counted when the season closes (closeStaffSeason); anyone it missed is counted here.
    const counted = original.career.some((c) => c.year === year)
    const p = employed && !counted ? { ...original, seasons: original.seasons + 1, lastNamedYear: year } : original
    const age = year + 1 - p.birthYear
    const developed = develop(p, age, decline)
    // Never hired: his entry year counts as the start of the idle stretch (§25.7).
    const idle = year - (p.lastNamedYear ?? p.entryYear - 1)
    const auto = !employed && age > decline - STAFF.autoRetireBeforeDecline && idle >= STAFF.idleYears
    const drift = !employed && idle >= STAFF.idleDrift.afterYears ? STAFF.idleDrift.chance : 0
    if (auto || rng.next() < Math.max(drift, staffRetirementChance(age, decline, employed))) {
      const role: StaffRole | null = 'role' in original ? (original.interimFrom ?? original.role) : 'GM'
      const job = original.teamId && role ? { teamId: original.teamId, role } : null
      const wins = 'role' in developed ? developed.career.filter((c) => c.role === 'HC').reduce((n, c) => n + c.wins, 0) : 0
      retired.push(retiredRecord(developed, kind, year, { reason: auto ? 'involuntary' : 'voluntary', ...(wins ? { careerWins: wins } : {}), ...(job ? { job } : {}) }))
    } else {
      active.push(developed)
    }
  }
  return { active, retired }
}

/** End of League Year step: every person's year, oldest processing first (§26.1, §27). */
export function closePeopleYear(state: GameState): GameState {
  const rng = createRng(state.rngState)
  const players = closePlayerYear(state, rng)
  const coaches = closeStaffYear(state, state.coaches, 'coach', (c, a, d) => developCoach(c, a, d, rng), rng)
  const gms = closeStaffYear(state, state.gms, 'gm', (g, a, d) => developGm(g, a, d, rng), rng)
  const next: GameState = {
    ...state,
    players: players.active,
    coaches: coaches.active,
    gms: gms.active,
    retired: [...state.retired, ...players.retired, ...coaches.retired, ...gms.retired],
    rngState: rng.state(),
  }
  // A long career ending is news (General Management & Coaching §15).
  let withNews = next
  for (const r of [...coaches.retired, ...gms.retired]) {
    if ((r.seasons ?? 0) < STAFF_NEWS_SEASONS || r.reason !== 'voluntary') continue
    const wins = r.careerWins ? ` with ${r.careerWins} wins as a head coach` : ''
    withNews = fireEvent(withNews, 'STAFF_RETIRED', { personName: `${r.firstName} ${r.lastName}`, seasons: r.seasons, role: r.kind === 'gm' ? 'general manager' : 'coach', wins })
  }
  return updateTalentRecord(withNews, () => ({ ...players.stats, coaches: coaches.active.length, gms: gms.active.length }))
}

/** Named seasons that make a retirement news. */
const STAFF_NEWS_SEASONS = 10
