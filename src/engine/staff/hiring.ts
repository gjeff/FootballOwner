import { teamDirectionOf } from '../league/teamDirection'
import { AI_HIRING, PROFILES, SALARY, SEVERANCE } from '@/data/staff'
import type { GameState, PendingDecision, Phase } from '@/types/game'
import type { Coach, CoachRole, Gm, StaffRole } from '@/types/people'
import { philosophyLocked } from '../league/teamSettings'
import { coachRolesFor } from '../league/universe/roles'
import { rebuildStaffViews } from '../scouting/perception'
import { fireEvent } from '../events/engine'
import { teamFullName } from '../league/teamNames'
import { createRng, type Rng } from '../util/rng'
import {
  coordinatorOf,
  findEmployee,
  fullName,
  gmOf,
  headCoachOf,
  holderOf,
  isGm,
  playCalling,
  defenseCalling,
  profileScore,
  ROLE_TITLES,
  salaryDemand,
  salaryDollars,
  staffSalary,
  type Employee,
} from './staff'

// Hiring, dismissal and career movement (General Management & Coaching §10-§14; Jeff, Dec 13).
// The owner picks from a small, stable shortlist of real candidates at their firm salary demand;
// AI franchises use the same shortlist and perceived information. Hiring happens in the offseason;
// a mid-season dismissal leaves an interim until then.

/** Phases in which jobs are filled. A vacancy arising later waits for the next Start of League Year. */
export const HIRING_PHASES: Phase[] = ['StartOfLeagueYear', 'FreeAgency', 'Draft', 'OffseasonWorkouts', 'TrainingCamp']
export const hiringOpen = (s: GameState) => HIRING_PHASES.includes(s.clock.phase)
/** Phases with games still to play: a fired head coach needs an interim. */
const SEASON_PHASES: Phase[] = ['Preseason', 'RegularSeason', 'Playoffs', 'Championship']
/** Coordinators may leave for a head coaching job elsewhere only in this window (Jeff, Dec 13). */
const promotionWindow = (s: GameState) => s.clock.phase === 'StartOfLeagueYear'

/** Named jobs every franchise fills now, in hiring order: GM, HC, then coordinators (§12). */
export function rolesFor(s: GameState): StaffRole[] {
  return [...(s.league.universe.hasGms ? (['GM'] as const) : []), ...coachRolesFor(s)]
}

/** The job a role's hire waits on (its recommender, §12-§13.1). */
export const prerequisiteOf = (s: GameState, role: StaffRole): StaffRole | null =>
  role === 'HC' ? (s.league.universe.hasGms ? 'GM' : null) : role === 'OC' || role === 'DC' ? 'HC' : null

export const vacanciesOf = (s: GameState, teamId: string) => rolesFor(s).filter((r) => !holderOf(s, teamId, r))

/** The decision id for a vacancy in one League Year. */
export const vacancyDecisionId = (year: number, teamId: string, role: StaffRole) => `staff-${year}-${teamId}-${role}`

const staffDecisions = (s: GameState) => s.decisions.filter((d) => d.kind === 'staffVacancy')
const listOf = (d: PendingDecision) => (Array.isArray(d.refs.candidateIds) ? d.refs.candidateIds : [])

/** Candidates on the owner's open shortlists: AI franchises can't take them meanwhile (Jeff, Dec 13). */
export const reservedIds = (s: GameState) => new Set(staffDecisions(s).flatMap(listOf))

/**
 * Who can take a job (§10, §12): anyone unattached of the right kind; for a head coaching job
 * also the franchise's own coordinators (internal promotion) and, in the promotion window, other
 * franchises' coordinators. No lateral moves between franchises.
 */
export function eligible(s: GameState, teamId: string, role: StaffRole, exclude: Set<string> = new Set()): Employee[] {
  const ok = (p: Employee) => !exclude.has(p.id)
  if (role === 'GM') return s.gms.filter((g) => !g.teamId && ok(g))
  return s.coaches.filter((c) => {
    if (!ok(c) || c.interimFrom) return false
    if (!c.teamId) return true
    if (role !== 'HC' || (c.role !== 'OC' && c.role !== 'DC')) return false
    return c.teamId === teamId || promotionWindow(s)
  })
}

const age = (s: GameState, p: Employee) => s.clock.leagueYear - p.birthYear
const doublings = (demand: number, role: StaffRole) => Math.log2(Math.max(1, demand) / salaryBase(role))
const salaryBase = (role: StaffRole) => SALARY.base[role]
const closeDecision = (s: GameState, id: string): GameState => ({ ...s, decisions: s.decisions.filter((d) => d.id !== id) })

/** Why a candidate made a shortlist. */
export type ShortlistReason = 'best' | 'alternative' | 'value' | 'young' | 'pass' | 'run' | 'stopPass' | 'stopRun'
export interface ShortlistPick { id: string; why: ShortlistReason }

/** Candidates on a shortlist, before any added suggestion. */
const SHORTLIST_SIZE = 4

/**
 * The shortlist (§13): Best Overall, Alternative Strengths, Best Value and Young Candidate, each
 * the highest-ranked candidate not already chosen. Fewer when the pool is small; never invented.
 *
 * An offensive coordinator decides how the team plays, so once passing is legal his list always
 * has the best pass-first and the best run-first candidate available (Jeff, Dec 17); the best
 * overall fills one of those places when he leans that way. With nobody clearly on one side,
 * the one who leans furthest toward it stands in. A defensive coordinator's list does the same
 * with the best pass-stopping and the best run-stopping candidates (Jeff, Dec 18).
 */
export function shortlistPicks(s: GameState, teamId: string, role: StaffRole, exclude: Set<string> = new Set()): ShortlistPick[] {
  const pool = eligible(s, teamId, role, exclude)
  const P = PROFILES
  const best = (p: Employee) => profileScore(p, role, 'best')
  const scorers: Record<ShortlistReason, (p: Employee) => number> = {
    best,
    alternative: (p) => profileScore(p, role, 'alternative'),
    value: (p) => best(p) - P.valuePerDoubling * doublings(salaryDemand(p, role), role),
    young: (p) => best(p) + P.youthPerYear * (P.youthPivot - age(s, p)),
    // Anyone who clearly leans that way, by ability; otherwise by how far he leans.
    pass: (p) => leaning(p, 'pass', best),
    run: (p) => leaning(p, 'run', best),
    stopPass: (p) => defensiveLeaning(p, 'pass', best),
    stopRun: (p) => defensiveLeaning(p, 'run', best),
  }
  const chosen: ShortlistPick[] = []
  const add = (why: ShortlistReason) => {
    let pick: Employee | null = null
    let top = -Infinity
    for (const p of pool) {
      if (chosen.some((c) => c.id === p.id)) continue
      const v = scorers[why](p)
      if (v > top) [pick, top] = [p, v]
    }
    if (pick) chosen.push({ id: pick.id, why })
    return pick
  }
  const first = add('best')
  const order: ShortlistReason[] = ['alternative', 'value', 'young']
  if (role === 'OC' && !philosophyLocked(s)) {
    const lean = first ? playCalling(first) : null
    order.splice(0, 1, ...(['pass', 'run'] as const).filter((side) => side !== lean))
  }
  if (role === 'DC' && !philosophyLocked(s)) {
    const lean = first ? defenseCalling(first) : null
    order.splice(0, 1, ...(['pass', 'run'] as const).filter((side) => side !== lean).map((side) => (side === 'pass' ? 'stopPass' : 'stopRun') as ShortlistReason))
  }
  for (const why of order) if (chosen.length < SHORTLIST_SIZE) add(why)
  return chosen
}

function leaning(p: Employee, side: 'pass' | 'run', ability: (p: Employee) => number): number {
  if (isGm(p)) return -Infinity
  if (playCalling(p) === side) return 1000 + ability(p)
  return side === 'pass' ? p.passTendency : 100 - p.passTendency
}

function defensiveLeaning(p: Employee, side: 'pass' | 'run', ability: (p: Employee) => number): number {
  if (isGm(p)) return -Infinity
  if (defenseCalling(p) === side) return 1000 + ability(p)
  return side === 'pass' ? p.defenseTendency : 100 - p.defenseTendency
}

export const shortlist = (...args: Parameters<typeof shortlistPicks>): string[] => shortlistPicks(...args).map((c) => c.id)

/** Who recommends for a role: the GM for a head coach, the head coach for coordinators (§13.1). */
export function recommenderOf(s: GameState, teamId: string, role: StaffRole): Employee | undefined {
  if (role === 'HC') return gmOf(s, teamId)
  if (role === 'OC' || role === 'DC') {
    const hc = headCoachOf(s, teamId)
    return hc && !hc.interimFrom ? hc : undefined
  }
  return undefined
}

/** Profile points a recommender gives up per doubling of salary demand: a steady owner's weighing. */
const SUGGESTION_COST_PER_DOUBLING = AI_HIRING.costPerDoubling.steady ?? 8

/**
 * The recommender's first choice (§13.1): his own reading of Industry Consensus, less what the
 * candidate would cost; for coordinators also compatibility with the head coach, especially
 * Pass/Run Tendency. Not a requirement.
 */
export function recommendation(s: GameState, teamId: string, role: StaffRole, exclude: Set<string> = new Set()): string | null {
  const by = recommenderOf(s, teamId, role)
  if (!by) return null
  const hc = role === 'OC' || role === 'DC' ? (by as Coach) : null
  let best: Employee | null = null
  let top = -Infinity
  for (const p of eligible(s, teamId, role, exclude)) {
    // The best this club should pay for (Jeff, Dec 14): salary weighed as a typical (steady) AI
    // owner weighs it. The best candidate regardless of cost stays first on the shortlist.
    let v = profileScore(p, role, 'best', by.id) - SUGGESTION_COST_PER_DOUBLING * doublings(salaryDemand(p, role), role)
    if (hc && !isGm(p)) v -= role === 'OC' ? 0.15 * Math.abs(hc.passTendency - p.passTendency) : 0.08 * Math.abs(hc.defenseTendency - p.defenseTendency)
    if (v > top) [best, top] = [p, v]
  }
  return best?.id ?? null
}

// ---- Employment changes ----

function book(s: GameState, teamId: string, amount: number): GameState {
  const fin = s.finances[teamId]
  if (!fin || amount <= 0) return s
  return {
    ...s,
    finances: { ...s.finances, [teamId]: { ...fin, cash: fin.cash - amount, actual: { ...fin.actual, expenses: { ...fin.actual.expenses, staff: fin.actual.expenses.staff + amount } } } },
  }
}

function replace(s: GameState, p: Employee): GameState {
  return isGm(p) ? { ...s, gms: s.gms.map((g) => (g.id === p.id ? p : g)) } : { ...s, coaches: s.coaches.map((c) => (c.id === p.id ? (p as Coach) : c)) }
}

/**
 * Hire someone into a job at his firm demand (§11). A promotion starts a new role tenure and pay
 * is reset to the new role's demand. A coordinator promoted from another franchise leaves a
 * vacancy there. GM and head coach changes give the franchise a fresh set of their opinions.
 */
export function hire(s: GameState, teamId: string, role: StaffRole, personId: string): GameState {
  const p = findEmployee(s, personId)
  if (!p || holderOf(s, teamId, role)) return s
  const year = s.clock.leagueYear
  const from = !isGm(p) && p.teamId ? { teamId: p.teamId, role: p.role } : null
  const employed = {
    ...p,
    teamId,
    salary: salaryDemand(p, role),
    roleSince: year,
    lastNamedYear: year,
    consensusAtHire: structuredClone(p.consensus),
  } as Employee
  if (!isGm(employed)) {
    ;(employed as Coach).role = role as CoachRole
    delete (employed as Coach).interimFrom
  }
  let next = replace(s, employed)
  if (role === 'GM') next = rebuildStaffViews(next, teamId, 'gm')
  if (role === 'HC') next = rebuildStaffViews(next, teamId, 'coach')
  const team = next.franchises.find((f) => f.id === teamId)
  if (from && team && from.teamId !== teamId) {
    const old = next.franchises.find((f) => f.id === from.teamId)
    next = fireEvent(next, 'COORDINATOR_PROMOTED', {
      teamId: team.id, personName: fullName(p), teamName: teamFullName(team), oldTeamName: old ? teamFullName(old) : 'another club', oldRole: ROLE_TITLES[from.role!].toLowerCase(),
    })
  }
  return next
}

/** Detach someone from his job: back to the candidate pool (§10). */
function release(s: GameState, p: Employee): GameState {
  const out = { ...p, teamId: null, salary: 0, roleSince: null, consensusAtHire: null } as Employee
  if (!isGm(out)) {
    ;(out as Coach).role = null
    delete (out as Coach).interimFrom
  }
  return replace(s, out)
}

/**
 * A new owner's franchise starts without the old staff (Jeff, Dec 14): its GM and coaches go back
 * to the pool, no severance and no news, and its evaluations fall to the scouts until he hires.
 */
export function releaseStaff(s: GameState, teamId: string): GameState {
  let next = s
  for (const p of [...s.gms, ...s.coaches]) if (p.teamId === teamId) next = release(next, p)
  return rebuildStaffViews(rebuildStaffViews(next, teamId, 'gm'), teamId, 'coach')
}

/** The dismissal's fixed severance (§11.2), in this year's dollars. */
export const severanceFor = (s: GameState, p: Employee) => Math.round(staffSalary(s, p) * SEVERANCE)

/**
 * Dismiss a named employee (§11.2): fixed severance against this year's books, then back to the
 * pool. With games still to play, a fired head coach's job goes to an interim, a coordinator if
 * there is one, until the offseason (Jeff, Dec 13).
 */
export function dismiss(s: GameState, personId: string): GameState {
  const p = findEmployee(s, personId)
  const teamId = p?.teamId
  if (!p || !teamId) return s
  const role = isGm(p) ? 'GM' : p.role
  const team = s.franchises.find((f) => f.id === teamId)
  let next = release(book(s, teamId, severanceFor(s, p)), p)
  if (role === 'HC' && SEASON_PHASES.includes(next.clock.phase)) next = appointInterim(next, teamId)
  if (role === 'GM') next = rebuildStaffViews(next, teamId, 'gm')
  if (role === 'HC') next = rebuildStaffViews(next, teamId, 'coach')
  if (team && role && (p.seasons >= 3 || role === 'HC')) {
    next = fireEvent(next, 'STAFF_DISMISSED', { teamId, personName: fullName(p), teamName: teamFullName(team), role: ROLE_TITLES[role].toLowerCase(), seasons: p.career.filter((c) => c.teamId === teamId).length })
  }
  return next
}

/** A coordinator steps up as interim head coach for the rest of the season; with none, an abstract stand-in coaches. */
function appointInterim(s: GameState, teamId: string): GameState {
  const options = (['OC', 'DC'] as const).map((r) => coordinatorOf(s, teamId, r)).filter((c): c is Coach => !!c)
  if (!options.length) return s
  const pick = options.sort((a, b) => profileScore(b, 'HC') - profileScore(a, 'HC'))[0]!
  return replace(s, { ...pick, role: 'HC', interimFrom: pick.role as 'OC' | 'DC' })
}

/** Start of League Year: an interim head coach steps back into his coordinator job; the head coaching job opens. */
export function endInterims(s: GameState): GameState {
  if (!s.coaches.some((c) => c.interimFrom)) return s
  return {
    ...s,
    coaches: s.coaches.map((c) => {
      if (!c.interimFrom) return c
      const back: Coach = { ...c, role: c.interimFrom }
      delete back.interimFrom
      return back
    }),
  }
}

// ---- AI franchises (§13.2) ----

const pickOrder = <T>(items: T[], year: number) => {
  const k = items.length ? year % items.length : 0
  return [...items.slice(k), ...items.slice(0, k)]
}

/**
 * An AI owner's choice from his shortlist: often the recommendation, otherwise the best by his
 * own reading of Consensus, less what the demand costs him (finances and temperament).
 */
function aiChoose(s: GameState, teamId: string, role: StaffRole, ids: string[], suggested: string | null, rng: Rng): string | null {
  if (suggested && rng.next() < AI_HIRING.followSuggestion) return suggested
  const temperament = s.finances[teamId]?.owner ?? 'steady'
  const cash = s.finances[teamId]?.cash ?? 0
  const costWeight = (AI_HIRING.costPerDoubling[temperament] ?? 8) * (cash < 0 ? 1.5 : 1)
  const all = suggested && !ids.includes(suggested) ? [...ids, suggested] : ids
  let best: string | null = null
  let top = -Infinity
  for (const id of all) {
    const p = findEmployee(s, id)
    if (!p) continue
    const v = profileScore(p, role, 'best', `${teamId}-owner`) - costWeight * doublings(salaryDemand(p, role), role) + rng.normal(0, AI_HIRING.judgmentSd)
    if (v > top) [best, top] = [id, v]
  }
  return best
}

/**
 * Fill every AI franchise's open jobs in order (§12-§13.2). A coordinator promoted away leaves a
 * vacancy that is filled in the next pass. `includeUser` staffs the owner's franchise too (a
 * takeover start, where he inherits the staff).
 */
export function aiHire(s: GameState, opts: { includeUser?: boolean; staffing?: boolean; rng?: Rng } = {}): GameState {
  const rng = opts.rng ?? createRng(s.rngState)
  let next = s
  for (let pass = 0; pass < 4; pass++) {
    let changed = false
    for (const t of pickOrder(next.franchises, next.clock.leagueYear)) {
      if (t.id === next.userFranchiseId && !opts.includeUser) continue
      for (const role of vacanciesOf(next, t.id)) {
        const exclude = reservedIds(next)
        // Staffing a league at New Game: everyone starts from the pool, no one is promoted away.
        if (opts.includeUser || opts.staffing) for (const c of next.coaches) if (c.teamId) exclude.add(c.id)
        const ids = shortlist(next, t.id, role, exclude)
        const choice = aiChoose(next, t.id, role, ids, recommendation(next, t.id, role, exclude), rng)
        if (!choice) continue
        next = hire(next, t.id, role, choice)
        changed = true
      }
    }
    if (!changed) break
  }
  return opts.rng ? next : { ...next, rngState: rng.state() }
}

// ---- The owner's vacancies (§12-§14) ----

/**
 * Why a job is open (Jeff, Dec 17), from what became of the man who held it last season. Null when
 * there is nothing to tell: a new league or owner, or a job already empty then.
 */
export function vacancyReason(s: GameState, teamId: string, role: StaffRole, dismissed?: Employee): string | null {
  const title = ROLE_TITLES[role].toLowerCase()
  if (dismissed) return `You let go of your ${title}, ${fullName(dismissed)}.`
  const last = s.clock.leagueYear - 1
  if (last < s.league.foundedYear) return null
  const retired = s.retired.find((r) => r.retiredYear === last && r.job?.teamId === teamId && r.job.role === role)
  if (retired) return `Your ${title}, ${fullName(retired)}, retired after the season.`
  const held = [...s.coaches, ...s.gms].find((p) => p.career.some((c) => c.year === last && c.teamId === teamId && c.role === role))
  if (!held) return null
  const name = fullName(held)
  if (held.career.some((c) => c.year === last && c.teamId === teamId && c.interim)) return `${name} finished last season as your interim ${title}.`
  if (!held.teamId) return `You let go of your ${title}, ${name}.`
  const now = isGm(held) ? 'GM' : held.role
  if (!now) return null
  const team = s.franchises.find((f) => f.id === held.teamId)
  if (held.teamId === teamId) return `You promoted your ${title}, ${name}, to ${ROLE_TITLES[now].toLowerCase()}.`
  return `Your ${title}, ${name}, was hired as ${ROLE_TITLES[now].toLowerCase()} of the ${team ? teamFullName(team) : 'another club'}.`
}

/**
 * Open a stable shortlist decision for each of the owner's vacancies (Jeff, Dec 13: reopening
 * never rerolls it; one of them must be hired to go on). Candidates on one list aren't on another.
 * A suggestion is added once the recommender is in place.
 */
export function raiseStaffVacancies(s: GameState, dismissed?: Employee): GameState {
  const teamId = s.userFranchiseId
  // A league being prepared has no owner yet (Continue an Existing League): nothing to raise.
  if (!teamId || !hiringOpen(s)) return s
  const year = s.clock.leagueYear
  let decisions = [...s.decisions]
  const listed = () => new Set(decisions.filter((d) => d.kind === 'staffVacancy').flatMap(listOf))
  // Jobs filled meanwhile (a promotion) close their decisions.
  decisions = decisions.filter((d) => d.kind !== 'staffVacancy' || !holderOf(s, teamId, d.refs.role as StaffRole))
  for (const role of vacanciesOf(s, teamId)) {
    const id = vacancyDecisionId(year, teamId, role)
    if (decisions.some((d) => d.id === id)) continue
    const picks = shortlistPicks(s, teamId, role, listed())
    const ids = picks.map((c) => c.id)
    const reason = vacancyReason(s, teamId, role, dismissed && (isGm(dismissed) ? 'GM' : dismissed.role) === role ? dismissed : undefined)
    decisions.push({ id, kind: 'staffVacancy', mandatory: ids.length > 0, createdOn: s.clock.date, refs: { franchiseId: teamId, role, candidateIds: ids, why: picks.map((c) => `${c.id}:${c.why}`), suggestedId: '', ...(reason ? { reason } : {}) } })
  }
  // Recommendations, once the recommender is hired; fixed from then on. One at a time, so a
  // suggestion added to one list is never suggested (or listed) for another job too: both
  // coordinator jobs can be open at once (Jeff, Dec 13: his new OC showed up as the DC suggestion).
  for (let i = 0; i < decisions.length; i++) {
    const d = decisions[i]!
    if (d.kind !== 'staffVacancy' || d.refs.suggestedId || d.refs.franchiseId !== teamId) continue
    const role = d.refs.role as StaffRole
    if (prerequisiteOf(s, role) && holderOf(s, teamId, prerequisiteOf(s, role)!) === undefined) continue
    const others = new Set([...listed()].filter((x) => !listOf(d).includes(x)))
    const pick = recommendation(s, teamId, role, others)
    if (!pick) continue
    const ids = listOf(d).includes(pick) ? listOf(d) : [...listOf(d), pick]
    decisions[i] = { ...d, refs: { ...d.refs, candidateIds: ids, suggestedId: pick } }
  }
  return { ...s, decisions }
}

/** Whether the owner can fill this vacancy now: his Team Settings are set (new games) and its prerequisite job is filled (§12). */
export function canFill(s: GameState, d: PendingDecision): boolean {
  if (teamDirectionOf(s)) return false
  const pre = prerequisiteOf(s, d.refs.role as StaffRole)
  return !pre || !!holderOf(s, String(d.refs.franchiseId), pre)
}

/** The owner hires one of his shortlisted candidates, accepting the demand (§14). */
export function hireFromShortlist(s: GameState, decisionId: string, candidateId: string): GameState {
  const d = s.decisions.find((x) => x.id === decisionId)
  if (!d || d.kind !== 'staffVacancy' || !listOf(d).includes(candidateId) || !canFill(s, d)) return s
  const teamId = String(d.refs.franchiseId)
  const role = d.refs.role as StaffRole
  const candidate = findEmployee(s, candidateId)
  if (!candidate || !eligible(s, teamId, role).some((p) => p.id === candidateId)) return s
  const poachedFrom = !isGm(candidate) && candidate.teamId && candidate.teamId !== teamId ? candidate.teamId : null
  let next = closeDecision(hire(s, teamId, role, candidateId), decisionId)
  next = dropFromShortlists(next, candidateId)
  if (poachedFrom) next = aiHire(next)
  return raiseStaffVacancies(next)
}

/**
 * Someone hired is off every other open shortlist. If he was a list's suggestion, the
 * recommender picks again (the list itself stays otherwise as it was).
 */
function dropFromShortlists(s: GameState, personId: string): GameState {
  const decisions = s.decisions.map((d) => {
    if (d.kind !== 'staffVacancy' || !listOf(d).includes(personId)) return d
    const ids = listOf(d).filter((x) => x !== personId)
    return { ...d, mandatory: ids.length > 0 || d.mandatory, refs: { ...d.refs, candidateIds: ids, suggestedId: d.refs.suggestedId === personId ? '' : String(d.refs.suggestedId ?? '') } }
  })
  return { ...s, decisions }
}

/** The owner dismisses one of his employees; in the offseason the vacancy is raised at once. */
export function dismissForUser(s: GameState, personId: string): GameState {
  const p = findEmployee(s, personId)
  if (!p || p.teamId !== s.userFranchiseId) return s
  return raiseStaffVacancies(dismiss(s, personId), p)
}

/** Real salary of a candidate's demand for a role, in this year's dollars. */
export const demandDollars = (s: GameState, p: Employee, role: StaffRole) => salaryDollars(s, salaryDemand(p, role))

export type { Gm }