import { AWARD_ORDER, AWARD_TITLES } from '@/data/awards'
import type { GameState, PendingDecision } from '@/types/game'
import type { ConsensusValue, StaffRole } from '@/types/people'
import { teamFullName } from '../league/teamNames'
import { teamDirectionOf } from '../league/teamDirection'
import { philosophyLocked } from '../league/teamSettings'
import { canFill, demandDollars, hiringOpen, prerequisiteOf, recommenderOf, rolesFor, severanceFor, type ShortlistReason } from './hiring'
import { band, defenseCalling, findEmployee, profileScore, fullName, holderOf, isGm, keyedRng, playCalling, ROLE_TITLES, staffSalary, tenureYears, type Employee } from './staff'

// What the owner sees of his employees and candidates (General Management & Coaching §7, §14):
// Industry Consensus bands, known specialties and tendencies, salary, tenure and career results.
// Never actual ratings, hidden positional valuations or future potential.

export const ATTRIBUTE_LABELS: Record<string, string> = {
  evaluation: 'Player Evaluation',
  development: 'Player Development',
  tactician: 'Tactician',
  motivator: 'Motivator',
  disciplinarian: 'Disciplinarian',
  scoutingOperations: 'Scouting Operations',
  negotiation: 'Negotiation',
  rosterManagement: 'Roster Management',
}

export interface BandRow {
  key: string
  label: string
  value: number
  low: number
  high: number
  /** The band when he was hired into his current job, if he has one. */
  atHire?: { value: number; low: number; high: number }
}

export interface Spectrum {
  label: string
  /** 0-100 position of the marker. */
  value: number
  left: string
  right: string
  /** A plain reading: "Balanced", "Leans offense", ... */
  reading: string
}

export interface EmployeeSummary {
  id: string
  name: string
  age: number
  teamId: string | null
  /** "Head Coach, Akron Riverbats", "Available". */
  status: string
  role: StaffRole | null
  bands: BandRow[]
  spectra: Spectrum[]
  /** This year's dollars. */
  salary: number | null
  tenure: number
  seasons: number
  record: string | null
}

const bandOf = (c: ConsensusValue) => ({ value: c.value, ...band(c) })

function bandRows(p: Employee): BandRow[] {
  const consensus = p.consensus as Record<string, ConsensusValue>
  const atHire = p.consensusAtHire as Record<string, ConsensusValue> | null
  return Object.keys(consensus).map((k) => ({
    key: k,
    label: ATTRIBUTE_LABELS[k] ?? k,
    ...bandOf(consensus[k]!),
    ...(atHire?.[k] ? { atHire: bandOf(atHire[k]!) } : {}),
  }))
}

const lean = (v: number, left: string, right: string) =>
  v >= 70 ? `${right} specialist` : v >= 56 ? `Leans ${right.toLowerCase()}` : v <= 30 ? `${left} specialist` : v <= 44 ? `Leans ${left.toLowerCase()}` : 'Balanced'

const CALLS = { pass: 'Pass-first', run: 'Run-first', balanced: 'Balanced' }
const DEFENSE_CALLS = { pass: 'Stops the pass first', run: 'Stops the run first' }

/** Known characteristics (§4.5, §5.6, §5.7). Tendencies only once passing is legal. */
function spectra(s: GameState, p: Employee): Spectrum[] {
  const out: Spectrum[] = [{ label: isGm(p) ? 'Evaluates best' : 'Specialty', value: p.specialty, left: 'Defense', right: 'Offense', reading: lean(p.specialty, 'Defense', 'Offense') }]
  if (!isGm(p) && !philosophyLocked(s)) {
    const t = (v: number, l: string, r: string) => (v >= 62 ? r : v <= 38 ? l : 'Balanced')
    out.push({ label: 'Play calling', value: p.passTendency, left: 'Run', right: 'Pass', reading: CALLS[playCalling(p) ?? 'balanced'] })
    out.push({ label: 'Defense', value: p.defenseTendency, left: 'Stop the run', right: 'Stop the pass', reading: t(p.defenseTendency, 'Run-stopping', 'Pass-stopping') })
  }
  return out
}

/**
 * The traits worth showing for a job: a coordinator's offense/defense specialty is already in his
 * overall, and an offensive coordinator's defensive tendency (or a defensive coordinator's play
 * calling) doesn't bear on the job. Everyone else shows everything.
 */
export function coordinatorTraits(spectra: Spectrum[], role: StaffRole | null): Spectrum[] {
  if (role === 'OC') return spectra.filter((x) => x.label !== 'Specialty' && x.label !== 'Defense')
  if (role === 'DC') return spectra.filter((x) => x.label !== 'Specialty' && x.label !== 'Play calling')
  return spectra
}

const recordOf = (p: Employee, filter: (c: Employee['career'][number]) => boolean = () => true) => {
  const rows = p.career.filter(filter)
  if (!rows.length) return null
  const t = rows.reduce((a, c) => ({ w: a.w + c.wins, l: a.l + c.losses, t: a.t + c.ties }), { w: 0, l: 0, t: 0 })
  return `${t.w}-${t.l}${t.t ? `-${t.t}` : ''}`
}

export function employeeSummary(s: GameState, p: Employee): EmployeeSummary {
  const role = isGm(p) ? (p.teamId ? 'GM' : null) : p.role
  const team = p.teamId ? s.franchises.find((f) => f.id === p.teamId) : undefined
  const title = role ? (!isGm(p) && p.interimFrom ? 'Interim Head Coach' : ROLE_TITLES[role]) : null
  return {
    id: p.id,
    name: fullName(p),
    age: s.clock.leagueYear - p.birthYear,
    teamId: p.teamId,
    status: title && team ? `${title}, ${teamFullName(team)}` : 'Available',
    role,
    bands: bandRows(p),
    spectra: spectra(s, p),
    salary: role ? staffSalary(s, p) : null,
    tenure: tenureYears(s, p),
    seasons: p.seasons,
    record: recordOf(p),
  }
}

// ---- The owner's staff screen ----

export interface StaffSlot {
  role: StaffRole
  title: string
  person: EmployeeSummary | null
  /** Severance if he is dismissed now. */
  severance: number
  /** A coordinator stepped up for the rest of the season. */
  interim: boolean
  /** The vacancy's open shortlist, if any. */
  decisionId: string | null
  /** Why a vacancy isn't being filled right now. */
  note: string | null
}

export function staffSlots(s: GameState, teamId = s.userFranchiseId): StaffSlot[] {
  return rolesFor(s).map((role) => {
    const p = holderOf(s, teamId, role)
    const d = s.decisions.find((x) => x.kind === 'staffVacancy' && x.refs.franchiseId === teamId && x.refs.role === role)
    const pre = prerequisiteOf(s, role)
    const note = p ? null : d ? (canFill(s, d) ? null : teamDirectionOf(s) ? 'Set your Team Settings first.' : `Hire your ${ROLE_TITLES[pre!].toLowerCase()} first.`) : hiringOpen(s) ? 'No candidates are available.' : 'Filled in the offseason, at the Start of League Year.'
    return {
      role,
      title: ROLE_TITLES[role],
      person: p ? employeeSummary(s, p) : null,
      severance: p ? severanceFor(s, p) : 0,
      interim: !!p && !isGm(p) && !!p.interimFrom,
      decisionId: d?.id ?? null,
      note,
    }
  })
}

export interface Candidate extends EmployeeSummary {
  /** Firm demand for this job, this year's dollars. */
  demand: number
  suggested: boolean
  /** "Your offensive coordinator", "Offensive Coordinator, Akron Riverbats". */
  currentJob: string | null
  /** He works for the owner already (internal promotion). */
  internal: boolean
  /** An offensive coordinator's play calling, once passing is legal: "Pass-first" or "Run-first", null when balanced. */
  calls: string | null
  /** Why the owner might consider him, in a sentence or two. */
  pitch: string
  /**
   * Overall for this job, 0-100 (Jeff, Dec 14): the industry's view, and the recommender's own
   * reading where there is one. A coordinator's offense/defense specialty is already in it.
   */
  overall: number
  recommenderOverall: number | null
}

/** A vacancy's shortlist, in its stable order, with the recommendation marked (§13-§14). */
export function shortlistView(s: GameState, d: PendingDecision): { role: StaffRole; title: string; reason: string | null; recommender: string | null; candidates: Candidate[] } {
  const role = d.refs.role as StaffRole
  const teamId = String(d.refs.franchiseId)
  const ids = Array.isArray(d.refs.candidateIds) ? d.refs.candidateIds : []
  const candidates: Candidate[] = []
  for (const id of ids) {
    const p = findEmployee(s, id)
    if (!p) continue
    const base = employeeSummary(s, p)
    const internal = p.teamId === teamId
    const currentJob = p.teamId ? (internal ? `Your ${base.status.split(',')[0]!.toLowerCase()}` : base.status) : null
    const by = recommenderOf(s, teamId, role)
    candidates.push({
      ...base,
      demand: demandDollars(s, p, role),
      suggested: d.refs.suggestedId === id,
      currentJob,
      internal,
      calls: philosophyLocked(s) ? null
        : role === 'OC' ? playCalling(p) && CALLS[playCalling(p)!]
        : role === 'DC' ? defenseCalling(p) && DEFENSE_CALLS[defenseCalling(p)!]
        : null,
      pitch: '',
      overall: Math.round(profileScore(p, role, 'best')),
      recommenderOverall: by ? Math.round(profileScore(p, role, 'best', by.id)) : null,
    })
  }
  const others = candidates.map((c) => c.demand)
  const widths = candidates.map((c) => widthOf(findEmployee(s, c.id)!))
  const typical = widths.reduce((a, b) => a + b, 0) / Math.max(1, widths.length)
  // Lists from older saves don't say why; those kept a fixed order.
  const noted = new Map((Array.isArray(d.refs.why) ? d.refs.why : []).map((x) => x.split(':') as [string, ShortlistReason]))
  const why = (id: string, i: number): ShortlistReason => noted.get(id) ?? (noted.size ? 'alternative' : (['best', 'alternative', 'value', 'young'] as const)[Math.min(i, 3)]!)
  for (const [i, c] of candidates.entries()) c.pitch = candidatePitch(s, teamId, role, findEmployee(s, c.id)!, c, why(c.id, i), others, typical)
  const recommender = role === 'HC' ? "GM's Suggestion" : role === 'OC' || role === 'DC' ? "Head Coach's Suggestion" : null
  return { role, title: ROLE_TITLES[role], reason: typeof d.refs.reason === 'string' ? d.refs.reason : null, recommender, candidates }
}

export interface CareerRow {
  key: string
  year: number
  team: string
  role: string
  record: string
  champion: boolean
  /** Season awards he won that year. */
  awards: string[]
  /** A coordinator's unit in the league that year, by total yards: "3rd". Empty for any other job. */
  rank: string
}

const ordinal = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`

/** Where a team's offense (yards gained) or defense (yards allowed) finished, from the totals every season keeps. */
function unitRank(s: GameState, teamId: string, year: number, role: 'OC' | 'DC'): string {
  const yards = [...s.franchises, ...s.foldedFranchises].flatMap((f) => {
    const t = f.seasons.find((r) => r.year === year)?.totals
    if (!t?.games) return []
    return [{ id: f.id, y: (role === 'OC' ? t.rushYds + t.passYds : -(t.rushYdsAllowed + t.passYdsAllowed)) / t.games }]
  })
  const mine = yards.find((x) => x.id === teamId)
  return mine ? ordinal(1 + yards.filter((x) => x.y > mine.y).length) : ''
}

/** Career seasons for the Employee Card, newest first. */
export function careerRows(s: GameState, p: Employee): CareerRow[] {
  return [...p.career].reverse().map((c) => {
    const f = s.franchises.find((x) => x.id === c.teamId) ?? s.foldedFranchises.find((x) => x.id === c.teamId)
    const won = s.awards?.find((a) => a.year === c.year)?.winners ?? {}
    return {
      key: `${c.year}-${c.teamId}`,
      year: c.year,
      team: f ? teamFullName(f) : '—',
      role: c.interim ? 'HC (interim)' : c.role,
      record: `${c.wins}-${c.losses}${c.ties ? `-${c.ties}` : ''}`,
      champion: c.champion,
      awards: AWARD_ORDER.filter((id) => won[id]?.id === p.id && won[id]?.teamId === c.teamId).map((id) => AWARD_TITLES[id]),
      rank: c.role === 'OC' || c.role === 'DC' ? unitRank(s, c.teamId, c.year, c.role) : '',
    }
  })
}

export { findEmployee }

// ---- Why consider him (Jeff, Dec 13) ----

/** The widest band in his consensus: how little the industry knows about him. */
const widthOf = (p: Employee) => Math.max(...Object.values(p.consensus as Record<string, ConsensusValue>).map((x) => x.uncertainty))
// A sentence on why he made the shortlist, from the profile that picked him (Best
// Overall, Alternative Strengths, Best Value, Young Candidate, or the best pass-first or
// run-first coordinator; the profile labels stay hidden), and one fact that bears on the owner's choice.
// Only Industry Consensus and known traits, never actual ratings. The wording is fixed per
// candidate (a hash, not the game RNG), so reopening the shortlist never changes it.

/** Skills as they read in a sentence ("his eye for talent"). */
const SKILL_PROSE: Record<string, string> = {
  evaluation: 'eye for talent', development: 'player development', tactician: 'game-day tactics', motivator: 'ability to motivate',
  disciplinarian: 'discipline', scoutingOperations: 'scouting operations', negotiation: 'negotiating', rosterManagement: 'roster management',
}

const pick = <T>(id: string, salt: string, options: T[]): T => options[keyedRng(id, 'pitch', salt).int(0, options.length - 1)]!

function candidatePitch(s: GameState, teamId: string, role: StaffRole, p: Employee, c: Candidate, why: ShortlistReason, demands: number[], typicalWidth: number): string {
  const job = ROLE_TITLES[role].toLowerCase()
  const consensus = p.consensus as Record<string, ConsensusValue>
  const ranked = Object.entries(consensus).sort((a, b) => b[1].value - a[1].value)
  const top = SKILL_PROSE[ranked[0]![0]] ?? ranked[0]![0]
  const second = SKILL_PROSE[ranked[1]![0]] ?? ranked[1]![0]
  const avgDemand = demands.reduce((a, b) => a + b, 0) / Math.max(1, demands.length)
  const cheaper = Math.round((1 - c.demand / avgDemand) * 100)

  const reasons: Record<ShortlistReason, string[]> = {
    best: [
      `Around the league he is regarded as the most complete ${job} available.`,
      `The industry's view is that no one on the market is a better all-round ${job}.`,
      `On reputation alone, he is the strongest candidate for the job.`,
    ],
    alternative: [
      `He stands out for his ${top}, more than for any all-round reputation.`,
      `A different kind of ${job}: his reputation rests on ${top} and ${second}.`,
      `If ${top} matters most to you, he is the one people point to.`,
    ],
    value: [
      cheaper > 5 ? `He asks about ${cheaper}% less than the others on this list for a solid reputation.` : `His demand is modest for what the industry thinks he brings.`,
      `A sensible price: not the biggest name, but respected for his ${top}.`,
      `Good value: the industry rates his ${top} well, and his asking price is reasonable.`,
    ],
    young: [
      `At ${c.age}, he is young enough to grow into the job and stay for years.`,
      `One of the younger candidates, he is still learning, and could become very good.`,
      `Young for a ${job}, with room to improve; early on, the industry may be underrating him.`,
    ],
    pass: [
      `If you want to throw the ball, he is the best of the coaches who lean that way.`,
      `The top candidate who likes to pass.`,
    ],
    run: [
      `If you want to run the ball, he is the best of the coaches who lean that way.`,
      `The top candidate who likes to run.`,
    ],
    stopPass: [
      `If shutting down passing games matters most to you, he is the best of the coaches built that way.`,
      `The top candidate whose defenses are built to stop the pass.`,
    ],
    stopRun: [
      `If you want a defense that stops the run first, he is the best of the coaches built that way.`,
      `The top candidate whose defenses are built to stop the run.`,
    ],
  }
  const lead = c.suggested
    ? pick(p.id, 'suggest', [
        `Your ${role === 'HC' ? 'general manager' : 'head coach'} thinks he is the right man for the job.`,
        role === 'HC' ? `He is your general manager's choice for the job.` : `Your head coach wants him; he fits the way your head coach runs things.`,
      ])
    : pick(p.id, 'reason', reasons[why])

  // One supporting fact, most telling first.
  const facts: string[] = []
  if (c.internal) facts.push(pick(p.id, 'internal', ['He already knows your players and your organization.', 'Promoting him keeps continuity on your staff.']))
  else if (c.currentJob) facts.push(`He has earned a chance to run his own team.`)
  const hc = p.career.filter((x) => x.role === 'HC')
  if (hc.length >= 2 && role === 'HC') {
    const w = hc.reduce((a, x) => a + x.wins, 0)
    const l = hc.reduce((a, x) => a + x.losses, 0)
    const titles = hc.filter((x) => x.champion).length
    facts.push(titles ? `He has won ${titles === 1 ? 'a championship' : `${titles} championships`} as a head coach.` : `He has a ${w}-${l} record over ${hc.length} seasons as a head coach.`)
  }
  const settings = s.franchises.find((f) => f.id === teamId)?.settings
  if (settings && !isGm(p) && role !== 'GM') {
    const yourSide = settings.allocation.offense - settings.allocation.defense
    if (Math.abs(yourSide) >= 10 && Math.abs(p.specialty - 50) >= 10 && Math.sign(yourSide) === Math.sign(p.specialty - 50) && role === 'HC') {
      facts.push(`His ${p.specialty > 50 ? 'offensive' : 'defensive'} background fits where you are putting your resources.`)
    }
    if (!philosophyLocked(s) && role !== 'DC' && Math.abs(settings.offensivePhilosophy - 50) >= 12 && Math.abs(p.passTendency - 50) >= 12 && Math.sign(settings.offensivePhilosophy - 50) === Math.sign(p.passTendency - 50)) {
      facts.push(`His ${p.passTendency > 50 ? 'pass-first' : 'run-first'} play calling suits the roster you are building.`)
    }
    if (!philosophyLocked(s) && role === 'DC' && Math.abs(settings.defensivePhilosophy - 50) >= 12 && Math.abs(p.defenseTendency - 50) >= 12 && Math.sign(settings.defensivePhilosophy - 50) === Math.sign(p.defenseTendency - 50)) {
      facts.push(`His focus on stopping the ${p.defenseTendency > 50 ? 'pass' : 'run'} suits the defense you are building.`)
    }
  }
  // How well known he is, only when it sets him apart from the rest of the list.
  const widest = widthOf(p)
  if (widest >= 15 && widest >= typicalWidth + 3) facts.push(pick(p.id, 'unknown', ['Little is known about him yet, which cuts both ways.', 'He is largely unproven, so the estimates could be well off in either direction.']))
  else if (widest <= 8 && widest <= typicalWidth - 3) facts.push(pick(p.id, 'known', ['After years in the league, what you see is what you get.', 'His long record means the industry knows him well.']))
  return facts.length ? `${lead} ${facts[0]}` : lead
}
