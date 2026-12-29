import { AI_DISMISSAL, CONSENSUS, SALARY } from '@/data/staff'
import { AWARDS } from '@/data/awards'
import type { AwardId } from '@/types/awards'
import type { GameState } from '@/types/game'
import type { Coach, ConsensusValue, Gm, StaffRole, StaffSeason } from '@/types/people'
import { fireEvent } from '../events/engine'
import { teamFullName } from '../league/teamNames'
import { createRng, type Rng } from '../util/rng'
import { aiHire, dismiss, endInterims, raiseStaffVacancies } from './hiring'
import { fullName, isGm, salaryDemand, staffSalary, tenureYears, type Employee } from './staff'

// The named employees' year (General Management & Coaching §7, §9-§11): salaries move at the
// Start of League Year and jobs are filled; at the End of League Year the season goes on each
// career record, Industry Consensus is revised from what the industry saw, and AI owners decide
// whether to keep their people.

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const roleOf = (p: Employee): StaffRole | null => (isGm(p) ? (p.teamId ? 'GM' : null) : p.role)

/**
 * Annual salary adjustment (§11.1), in real terms so General Salary Inflation is already in the
 * year's dollars: the Market Value Adjustment closes part of a positive gap to his current demand
 * (a falling market never cuts pay), then the Tenure Premium compounds with consecutive service.
 */
export function adjustSalaries(s: GameState): GameState {
  const year = s.clock.leagueYear
  const adjust = <T extends Employee>(p: T): T => {
    const role = roleOf(p)
    if (!role || !p.teamId || p.roleSince === null || p.roleSince >= year) return p
    const market = salaryDemand(p, role)
    let salary = p.salary + Math.max(0, market - p.salary) * SALARY.marketShare
    salary *= 1 + Math.min(SALARY.tenureCap, SALARY.tenurePerYear * (year - p.roleSince))
    return { ...p, salary: Math.round(salary) }
  }
  return { ...s, coaches: s.coaches.map(adjust), gms: s.gms.map(adjust) }
}

/** Start of League Year: interims step back, pay moves, then the owner's vacancies (reserving his shortlists) and the AI franchises' hiring. */
export function startStaffYear(s: GameState): GameState {
  let next = adjustSalaries(endInterims(s))
  next = raiseStaffVacancies(next)
  next = aiHire(next)
  next = raiseStaffVacancies(next)
  const year = next.clock.leagueYear
  const stamp = <T extends Employee>(p: T): T => (p.teamId && p.lastNamedYear !== year ? { ...p, lastNamedYear: year } : p)
  return { ...next, coaches: next.coaches.map(stamp), gms: next.gms.map(stamp) }
}

// ---- End of League Year ----

const winPct = (r: { wins: number; losses: number; ties: number }) => {
  const g = r.wins + r.losses + r.ties
  return g ? (r.wins + r.ties / 2) / g : 0.5
}

/** League penalties per game, from every franchise's season totals. */
function leaguePenaltyRate(s: GameState, year: number): number | null {
  let pen = 0
  let games = 0
  for (const f of s.franchises) {
    const t = f.seasons.at(-1)
    if (t?.year === year && t.totals) {
      pen += t.totals.penalties
      games += t.totals.games
    }
  }
  return games > 0 && pen > 0 ? pen / games : null
}

/**
 * Industry Consensus after a season (§7; Jeff Dec 13, option b): one reputation shift from the
 * results, spread across the role's attributes by relevance, plus Disciplinarian read from the
 * team's penalties. It needn't separate the employee from the players, the budget or luck. A
 * little real evidence leaks in, and the band narrows with each named season. Unattached
 * candidates are seen far less clearly.
 */
function reviseConsensus<K extends string>(
  consensus: Record<K, ConsensusValue>, actual: Record<K, number>, role: StaffRole | null, shift: number, penaltyShift: number, rng: Rng,
): Record<K, ConsensusValue> {
  const C = CONSENSUS
  const out = {} as Record<K, ConsensusValue>
  for (const k of Object.keys(consensus) as K[]) {
    const c = consensus[k]
    let value = c.value
    if (role) {
      const relevance = C.relevance[role]![k] ?? 0.5
      value += shift * relevance + (k === 'disciplinarian' ? penaltyShift : 0) + rng.normal(0, C.noiseSd)
      value += C.pullNamed * (actual[k] - value)
    } else {
      value += C.pullUnattached * (actual[k] - value)
    }
    const uncertainty = role ? Math.max(C.floor, Math.round((c.uncertainty - C.perNamedSeason) * 10) / 10) : c.uncertainty
    out[k] = { value: Math.round(clamp(value, 1, 100)), uncertainty }
  }
  return out
}

/** Coach or coordinator of the year: his standing in the industry rises (Jeff, Dec 29). */
function awardBonus(s: GameState, id: string, year: number): number {
  const won = Object.entries(s.awards?.find((a) => a.year === year)?.winners ?? {}).filter(([, w]) => w.id === id)
  return won.reduce((t, [k]) => t + (AWARDS.consensus[k as AwardId] ?? 0), 0)
}

/**
 * The season into each named employee's career (§7), his year counted, and the consensus
 * revised. Runs after the season closes, before the books and before anyone is let go.
 */
export function closeStaffSeason(s: GameState): GameState {
  const year = s.clock.leagueYear
  const rng = createRng(s.rngState)
  const penaltyRate = leaguePenaltyRate(s, year)
  const seasonOf = (teamId: string | null) => {
    const f = teamId ? s.franchises.find((x) => x.id === teamId) : undefined
    const r = f?.seasons.at(-1)
    return r?.year === year ? r : undefined
  }
  const update = <T extends Coach | Gm>(p: T): T => {
    const role = roleOf(p)
    const r = role ? seasonOf(p.teamId) : undefined
    if (!role || !r) {
      return { ...p, consensus: reviseConsensus(p.consensus as Record<string, ConsensusValue>, p.ratings as Record<string, number>, null, 0, 0, rng) } as T
    }
    const interim = !isGm(p) && !!p.interimFrom
    const entry: StaffSeason = { year, teamId: p.teamId!, role, wins: r.wins, losses: r.losses, ties: r.ties, champion: r.champion, ...(interim ? { interim } : {}) }
    const shift = CONSENSUS.reputationPerWinPct * (winPct(r) - 0.5) + (r.champion ? CONSENSUS.championBonus : 0) + awardBonus(s, p.id, year)
    const games = r.totals?.games ?? 0
    const penaltyShift =
      penaltyRate && games > 0 && r.totals && role !== 'GM' ? -CONSENSUS.penaltiesPerTenPct * ((r.totals.penalties / games / penaltyRate - 1) * 10) * (role === 'HC' ? 1 : 0.4) : 0
    return {
      ...p,
      career: [...p.career.filter((c) => c.year !== year || c.teamId !== p.teamId), entry],
      seasons: p.career.some((c) => c.year === year) ? p.seasons : p.seasons + 1,
      lastNamedYear: year,
      consensus: reviseConsensus(p.consensus as Record<string, ConsensusValue>, p.ratings as Record<string, number>, role, shift, penaltyShift, rng),
    } as T
  }
  const next: GameState = { ...s, coaches: s.coaches.map(update), gms: s.gms.map(update), rngState: rng.state() }
  return staffMilestones(next, s)
}

/** Recent win% in his current job, and how many seasons that covers. */
function recentRecord(p: Employee, year: number) {
  const mine = p.career.filter((c) => c.teamId === p.teamId && c.year > year - AI_DISMISSAL.seasons && (p.roleSince === null || c.year >= p.roleSince))
  if (!mine.length) return null
  const total = mine.reduce((t, c) => ({ wins: t.wins + c.wins, losses: t.losses + c.losses, ties: t.ties + c.ties }), { wins: 0, losses: 0, ties: 0 })
  return { pct: winPct(total), seasons: mine.length }
}

/**
 * AI owners judge their staff on recent results against expectations (Jeff, Dec 13), with
 * owners ranging from patient to impatient. Severance is paid; the jobs are filled at the next
 * Start of League Year. The owner's own staff are his to judge.
 */
export function aiDismissals(s: GameState): GameState {
  const A = AI_DISMISSAL
  const rng = createRng(s.rngState)
  const year = s.clock.leagueYear
  let next = s
  for (const p of [...s.gms, ...s.coaches]) {
    if (!p.teamId || p.teamId === s.userFranchiseId) continue
    const role = roleOf(p)
    const rec = recentRecord(p, year)
    if (!role || !rec) continue
    let chance = Math.min(A.cap, A.base + A.slope * Math.max(0, A.threshold - rec.pct))
    if (tenureYears(s, p) <= A.graceSeasons) chance *= A.graceFactor
    if (role === 'GM') chance *= A.gmFactor
    if (role === 'OC' || role === 'DC') chance *= A.coordinatorFactor
    chance *= A.temperament[s.finances[p.teamId]?.owner ?? 'steady'] ?? 1
    if (rng.next() < chance) next = dismiss(next, p.id)
  }
  return { ...next, rngState: rng.state() }
}

// ---- Generated news (§15) ----

/** A career wins record is news once it means something. */
const RECORD_NEWS_MIN_WINS = 50

/** A new distinction or record only, never the same news every year. */
function staffMilestones(s: GameState, before: GameState): GameState {
  let next = s
  const teamName = (id: string | null) => {
    const f = id ? s.franchises.find((x) => x.id === id) : undefined
    return f ? teamFullName(f) : ''
  }
  // Highest-paid coach: news only when the distinction passes to someone new.
  const top = s.coaches.filter((c) => c.teamId).sort((a, b) => staffSalary(s, b) - staffSalary(s, a))[0]
  if (top && top.id !== s.league.highestPaidCoachId) {
    next = { ...next, league: { ...next.league, highestPaidCoachId: top.id } }
    if (top.seasons >= 3) {
      const tenure = top.career.filter((c) => c.teamId === top.teamId).length
      next = fireEvent(next, 'HIGHEST_PAID_COACH', { teamId: top.teamId, lastName: top.lastName, personName: fullName(top), teamName: teamName(top.teamId), seasons: tenure, role: top.role === 'HC' ? 'Head Coach' : top.role === 'OC' ? 'Offensive Coordinator' : 'Defensive Coordinator' })
    }
  }
  // Long service with one franchise.
  for (const p of [...s.coaches, ...s.gms]) {
    if (!p.teamId) continue
    const tenure = p.career.filter((c) => c.teamId === p.teamId).length
    if (tenure === 20 || tenure === 25 || tenure === 30 || tenure === 40) {
      next = fireEvent(next, 'STAFF_TENURE', { teamId: p.teamId, personName: fullName(p), teamName: teamName(p.teamId), seasons: tenure, role: isGm(p) ? 'general manager' : 'coach' })
    }
  }
  // Career head coaching wins record: news when someone new takes it.
  const wins = (c: Coach) => c.career.filter((x) => x.role === 'HC').reduce((t, x) => t + x.wins, 0)
  const holder = (st: GameState) => {
    const best = [...st.coaches.map((c) => ({ id: c.id, wins: wins(c) })), ...st.retired.map((r) => ({ id: r.id, wins: r.careerWins ?? 0 }))]
    return best.sort((a, b) => b.wins - a.wins)[0]
  }
  const prev = holder(before)
  const now = holder(s)
  const leader = now && s.coaches.find((c) => c.id === now.id && c.teamId)
  if (leader && prev && now.id !== prev.id && now.wins > prev.wins && prev.wins >= RECORD_NEWS_MIN_WINS) {
    next = fireEvent(next, 'COACHING_WINS_RECORD', { teamId: leader.teamId, personName: fullName(leader), teamName: teamName(leader.teamId), wins: now.wins })
  }
  return next
}
