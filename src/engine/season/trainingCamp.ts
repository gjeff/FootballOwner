import { CAMP, CAMP_AI, CAMP_FOCUS_DEFAULT, CAMP_REVIEW } from '@/data/trainingCamp'
import { ATTRIBUTE_KEYS, PHYSICAL } from '@/data/players'
import { CONTACT_PRACTICE, PRACTICE_SEVERITY, SEVERITY_WEIGHT } from '@/data/season'
import { DURABILITY_DOUBLING, SEVERITY_DAYS } from '@/data/sim'
import type { CampFocus, CampNote, CampPlan, CampReport, TrainingCampState } from '@/types/camp'
import type { Franchise, GameState, TeamSettings } from '@/types/game'
import type { Player, PlayerAttributes } from '@/types/people'
import type { OrganizationView, Perception } from '@/types/scouting'
import { addDays, daysBetween } from '../calendar/dates'
import { nextPhase, weeksIn } from '../calendar/plan'
import { rebalanceAllocation } from '../league/allocation'
import { isAvailable, today } from '../league/availability'
import { isOnePlatoon, positionLabel } from '../league/positions'
import { baselineTeamSettings } from '../league/defaults'
import { teamNickname } from '../league/teamNames'
import { campGrowth } from '../league/universe/development'
import { optionRule } from '../rules/rules'
import { actualPassRun, evaluatorsOf, pruneViews, reassessAfterInjury, rosterValues, startersFor } from '../scouting/perception'
import { simBaselines } from '../sim/rules'
import { developmentCoaching, unitSkill } from '../staff/effects'
import { keyedRng, sideOfPosition } from '../staff/staff'
import { ageThresholds, talentEffects } from '../talent/thresholds'
import { createRng, type Rng } from '../util/rng'
import { campDays, injuryPhrase } from '../players/injuries'
import { injuryRecord, severityFrom } from './gameWeek'

// Training Camp (Jeff, Dec 30). When the phase opens every other club draws up its camp; the
// owner sets his on one screen. When it closes, all the camps are held at once: players improve by
// the work they got, some get hurt, and the best of it goes into the Training Camp Review.
//
// The work a club has is fixed: favoring one side or group takes it from the others (each player's
// share is measured against the club's average). Only the difficulty changes how much there is.

export const CAMP_GROUPS: CampFocus[] = ['starters', 'backups', 'young']
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const lerp = ([a, b]: readonly [number, number], t: number) => a + (b - a) * t

// ---- Plans ----

/** What a club's Team Settings ask of its camp. Difficulty isn't a team setting: 50 is ordinary. */
export function defaultCampPlan(t: TeamSettings): CampPlan {
  const { offense, defense } = t.allocation
  const starters = Math.round(lerp(CAMP_FOCUS_DEFAULT.starters, t.winNowVsFuture / 100))
  const backups = Math.round(lerp(CAMP_FOCUS_DEFAULT.backups, t.winNowVsFuture / 100))
  return { offense: offense + defense > 0 ? Math.round((100 * offense) / (offense + defense)) : 50, focus: { starters, backups, young: 100 - starters - backups }, difficulty: 50 }
}

/** A disciplinarian runs a hard camp, and so, a little, does a good teacher. */
function aiPlan(s: GameState, teamId: string, t: TeamSettings, rng: Rng): CampPlan {
  const base = defaultCampPlan(t)
  const A = CAMP_AI
  let focus: Record<string, number> = base.focus
  focus = rebalanceAllocation(focus, CAMP_GROUPS, 'starters', base.focus.starters + rng.normal(0, A.focusSd))
  focus = rebalanceAllocation(focus, CAMP_GROUPS, 'young', focus.young! + rng.normal(0, A.focusSd))
  const skill = (k: 'disciplinarian' | 'development') => unitSkill(s, teamId, k, null) - 50
  return {
    offense: Math.round(clamp(base.offense + rng.normal(0, A.offenseSd), 0, 100)),
    focus: focus as CampPlan['focus'],
    difficulty: Math.round(clamp(50 + A.perDiscipline * skill('disciplinarian') + A.perDevelopment * skill('development') + rng.normal(0, A.difficultySd), ...A.difficulty)),
  }
}

/** Camp opens: the other clubs have their plans. */
export function openTrainingCamp(s: GameState): GameState {
  const rng = createRng(s.rngState)
  const plans = Object.fromEntries(s.franchises.filter((f) => f.id !== s.userFranchiseId).map((f) => [f.id, aiPlan(s, f.id, f.settings, rng)]))
  return { ...s, rngState: rng.state(), trainingCamp: { year: s.clock.leagueYear, plans, owner: {}, report: null } }
}

const campNow = (s: GameState): TrainingCampState | null => (s.trainingCamp?.year === s.clock.leagueYear ? s.trainingCamp : null)

/** The average difficulty of the other clubs' camps. */
export function leagueDifficulty(s: GameState): number {
  const plans = Object.values(campNow(s)?.plans ?? {})
  return plans.length ? Math.round(plans.reduce((t, p) => t + p.difficulty, 0) / plans.length) : 50
}

/** The owner's defaults: his Team Settings, and a camp as hard as the league's average. */
export function ownerCampDefaults(s: GameState): CampPlan {
  // An existing league plays its first year before anyone has claimed a team: an even camp stands in.
  const settings = s.franchises.find((x) => x.id === s.userFranchiseId)?.settings ?? baselineTeamSettings(s.clock.leagueYear)
  return { ...defaultCampPlan(settings), difficulty: leagueDifficulty(s) }
}
export const ownerCampPlan = (s: GameState): CampPlan => ({ ...ownerCampDefaults(s), ...campNow(s)?.owner })

/** The owner's changes are for this camp only, and leave Team Settings alone. */
export function editCampPlan(s: GameState, change: Partial<Pick<CampPlan, 'offense' | 'difficulty'>> | { group: CampFocus; value: number } | 'reset'): GameState {
  const camp = campNow(s)
  if (!camp || camp.report) return s
  if (change === 'reset') return { ...s, trainingCamp: { ...camp, owner: {} } }
  const next: Partial<CampPlan> =
    'group' in change
      ? { focus: rebalanceAllocation(ownerCampPlan(s).focus, CAMP_GROUPS, change.group, change.value) as CampPlan['focus'] }
      : Object.fromEntries(Object.entries(change).map(([k, v]) => [k, Math.round(clamp(v as number, 0, 100))]))
  return { ...s, trainingCamp: { ...camp, owner: { ...camp.owner, ...next } } }
}

// ---- Who is who ----

export const isYoung = (p: Pick<Player, 'entryYear' | 'seasons'>) => p.entryYear !== undefined && p.seasons < CAMP.youngSeasons

/** A club's starters, by its staff's own view of them. */
export function campStarters(s: GameState, teamId: string): Set<string> {
  const who = evaluatorsOf(s, teamId)
  const roster = s.players.filter((p) => p.teamId === teamId)
  const counts = startersFor(s)
  const taken: Record<string, number> = {}
  const out = new Set<string>()
  const views = s.scouting.views[teamId] ?? {}
  for (const { p } of rosterValues(s, teamId, roster, views, who.includes('coach') ? 'coach' : who.includes('gm') ? 'gm' : 'scout')) {
    const n = taken[p.position] ?? 0
    if (n >= counts[p.position]) continue
    taken[p.position] = n + 1
    out.add(p.id)
  }
  return out
}

/** How many of the owner's players each group has. A young starter is in two. */
export function campGroupSizes(s: GameState): Record<CampFocus, number> {
  const roster = s.players.filter((p) => p.teamId === s.userFranchiseId)
  const starters = campStarters(s, s.userFranchiseId).size
  return { starters, backups: roster.length - starters, young: roster.filter(isYoung).length }
}

// ---- The work each player gets ----

type Part = 'offense' | 'defense' | 'specialTeams' | 'both'
const OFFENSE_SKILLS: (keyof PlayerAttributes)[] = ['throwingPower', 'passingAccuracy', 'ballCarrying', 'catching', 'routeRunning', 'runBlocking', 'passBlocking']
const DEFENSE_SKILLS: (keyof PlayerAttributes)[] = ['runDefense', 'passRush', 'passCoverage', 'tackling']
const KICKING_SKILLS: (keyof PlayerAttributes)[] = ['kickingPower', 'kickingAccuracy']
/** Which part of the plan works on this. Where the same men play both ways, it's the skill that has a side, not the man. */
const partOf = (p: Player, k: keyof PlayerAttributes, onePlatoon: boolean): Part =>
  !onePlatoon ? (sideOfPosition(p.position) ?? 'specialTeams')
  : OFFENSE_SKILLS.includes(k) ? 'offense' : DEFENSE_SKILLS.includes(k) ? 'defense' : KICKING_SKILLS.includes(k) ? 'specialTeams' : 'both'

/** The share of an even split each part gets, never nothing. Special Teams' share is the club's Team Setting. */
export function sideWork(plan: CampPlan, t: TeamSettings): Record<Part, number> {
  const st = t.allocation.specialTeams / 100
  const share = { offense: ((1 - st) * plan.offense) / 100, defense: ((1 - st) * (100 - plan.offense)) / 100, specialTeams: st }
  const f = CAMP.sideFloor
  const work = (k: 'offense' | 'defense' | 'specialTeams') => f + ((1 - f) * share[k]) / CAMP.evenSide[k]
  const offense = work('offense')
  const defense = work('defense')
  return { offense, defense, specialTeams: Math.min(CAMP.specialMax, work('specialTeams')), both: (offense + defense) / 2 }
}

export function focusWork(plan: CampPlan, p: Player, starter: boolean): number {
  const f = CAMP.focusFloor
  const work = (k: CampFocus) => f + ((1 - f) * plan.focus[k]) / CAMP.evenFocus[k]
  const role = work(starter ? 'starters' : 'backups')
  return isYoung(p) ? (role + work('young')) / 2 : role
}

export const difficultyWork = (d: number) => 1 + (CAMP.difficultyGrowth * (d - 50)) / 50
export const difficultyRisk = (d: number) => 2 ** ((d - 50) / CAMP.difficultyDoubling)

// ---- The camps ----

interface Outcome {
  p: Player
  starter: boolean
  /** Average points gained in the skills his position uses, and what an even camp would have given him. */
  gain: number
  expected: number
  injury?: { days: number; until: string }
}

const round = (v: number, rng: Rng) => Math.floor(v + rng.next())

export function runTrainingCamp(s: GameState): GameState {
  const camp = campNow(s)
  if (!camp || camp.report || !s.yearPlan) return s
  const rng = createRng(s.rngState)
  const year = s.clock.leagueYear
  const opens = today(s)
  const after = nextPhase(s.yearPlan, 'TrainingCamp')
  const days = Math.max(7, Math.min(CAMP.days, after ? daysBetween(opens, s.yearPlan.phases[after].start) : CAMP.days))
  const b = simBaselines(s.league.foundedYear)
  const contact = CONTACT_PRACTICE[optionRule(s, 'CONTACT_PRACTICE_RESTRICTIONS', 'Unrestricted')] ?? 1
  const taught = 1 - CAMP.noContactLoss * (1 - contact)
  const onePlatoon = isOnePlatoon(s)
  const effects = talentEffects(s)
  const support = s.franchises.reduce((t, f) => t + f.settings.coachingSupportBudget, 0) / Math.max(1, s.franchises.length)

  const byId = new Map(s.players.map((p) => [p.id, p]))
  let views = s.scouting.views
  const teams = new Map<string, Outcome[]>()

  for (const f of s.franchises) {
    const plan = f.id === s.userFranchiseId ? ownerCampPlan(s) : (camp.plans[f.id] ?? defaultCampPlan(f.settings))
    const starters = campStarters(s, f.id)
    const side = sideWork(plan, f.settings)
    const roster = s.players.filter((p) => p.teamId === f.id)
    const here = roster.filter((p) => isAvailable(p, opens))
    // The club's work is fixed: a man's share is against the average of those in camp.
    const work = new Map(here.map((p) => [p.id, focusWork(plan, p, starters.has(p.id))]))
    const meanWork = [...work.values()].reduce((t, v) => t + v, 0) / Math.max(1, work.size)
    const partWork = (p: Player) => (onePlatoon ? side.both : side[sideOfPosition(p.position) ?? 'specialTeams'])
    const meanSide = here.reduce((t, p) => t + partWork(p), 0) / Math.max(1, here.length)
    const amount = difficultyWork(plan.difficulty) * taught
    const teamViews: Record<string, OrganizationView> = { ...views[f.id] }
    const out: Outcome[] = []

    // A man who can't take part still loses camp's share of his year (development.ts reads this mark).
    for (const p of roster) byId.set(p.id, { ...p, campYear: year })
    for (const p of here) {
      const th = ageThresholds(s, p.position, effects)
      const base = campGrowth(p, year + 1 - p.birthYear, th, developmentCoaching(s, f.id, p.position, support))
      const luck = Math.max(0, rng.normal(1, CAMP.luck)) / 1.04 // mean of the clipped draw
      const mine = (work.get(p.id)! / meanWork) * amount * luck
      const attributes = { ...p.attributes }
      let gain = 0
      let expected = 0
      let counted = 0
      for (const k of ATTRIBUTE_KEYS) {
        if (k === 'durability') continue
        const g = PHYSICAL.includes(k) ? 'physical' : k === 'intelligence' || k === 'discipline' ? 'mental' : 'technical'
        if (!base[g]) continue
        const d = round((base[g] * mine * side[partOf(p, k, onePlatoon)]) / meanSide, rng)
        attributes[k] = Math.min(100, attributes[k] + d)
        gain += d
        expected += base[g]
        counted++
      }
      let next: Player = { ...byId.get(p.id)!, attributes }
      // The staff see him every day: what he gained shows in what they think of him.
      const v = teamViews[p.id]
      if (v) {
        const was = actualPassRun(p)
        const is = actualPassRun(next)
        const seen = (x?: Perception) => (x ? { ...x, pass: Math.round(clamp(x.pass + is.pass - was.pass, 0, 100)), run: Math.round(clamp(x.run + is.run - was.run, 0, 100)) } : x)
        teamViews[p.id] = { ...v, ...(v.coach ? { coach: seen(v.coach) } : {}), ...(v.gm ? { gm: seen(v.gm) } : {}), ...(v.scout ? { scout: seen(v.scout) } : {}) }
      }

      const row: Outcome = { p: next, starter: starters.has(p.id), gain: counted ? gain / counted : 0, expected: counted ? expected / counted : 0 }
      const perSession = (b.PRACTICE_INJURY_RATE / 1000) * contact * difficultyRisk(plan.difficulty) * 2 ** ((60 - p.attributes.durability) / DURABILITY_DOUBLING)
      if (rng.next() < 1 - (1 - Math.min(0.5, perSession)) ** CAMP.sessions) {
        const severity = severityFrom(rng, PRACTICE_SEVERITY)
        const [lo, hi] = SEVERITY_DAYS[severity]
        const out = Math.round((lo + rng.next() * (hi - lo)) * (severity === 'minor' ? 1 : b.INJURY_RECOVERY_DURATION))
        const start = addDays(opens, Math.floor(rng.next() * days))
        if (out >= 7) {
          next = { ...next, unavailability: [...next.unavailability, injuryRecord(s, next, severity, out, start, `camp-${start}-${p.id}`)] }
          if (teamViews[p.id]) teamViews[p.id] = reassessAfterInjury(s, f.id, next, teamViews[p.id]!, SEVERITY_WEIGHT[severity])
          row.injury = { days: out, until: addDays(start, out) }
        }
      }
      row.p = next
      byId.set(p.id, next)
      out.push(row)
    }
    views = { ...views, [f.id]: teamViews }
    teams.set(f.id, out)
  }

  const players = s.players.map((p) => byId.get(p.id)!)
  const next: GameState = { ...s, rngState: rng.state(), players, scouting: { ...s.scouting, views: pruneViews({ ...s, players }, views) } }
  return { ...next, trainingCamp: { ...camp, plans: {}, report: campReport(next, camp, teams) } }
}

// ---- The review ----

/** Regular-season weeks he'll miss, out of how many. */
function weeksMissed(s: GameState, until: string): { missed: number; of: number } {
  const weeks = weeksIn(s.yearPlan!, 'RegularSeason')
  return { missed: weeks.filter((w) => w.date < until).length, of: weeks.length }
}

const pick = <T>(list: readonly T[], ...key: string[]): T => list[Math.floor(keyedRng(...key).next() * list.length)]!

/** "rookie WR Jim Varney", "starting OL Patrick Henry", "WR Tom Ames". */
function who(s: GameState, o: Outcome): string {
  const kind = o.p.entryYear === s.clock.leagueYear ? 'rookie ' : o.starter ? 'starting ' : ''
  return `${kind}${positionLabel(s, o.p.position)} ${o.p.firstName} ${o.p.lastName}`
}
/** A club in a sentence. One without a nickname goes by its city: "for Denver", not "for the Denver". */
interface Club { plain: string; the: string; owns: string }
const clubOf = (f: Franchise): Club => {
  const plain = teamNickname(f)
  const the = f.mascot ? `the ${plain}` : plain
  return { plain, the, owns: the.endsWith('s') ? `${the}'` : `${the}'s` }
}
const upper = (t: string) => t[0]!.toUpperCase() + t.slice(1)

const SHINE = [
  (w: string, t: Club) => `${upper(w)} really shined in Training Camp for ${t.the}.`,
  (w: string, t: Club) => `${upper(w)} was the talk of ${t.owns} camp.`,
  (w: string, t: Club) => `${t.plain} ${w} looked like a different player this summer.`,
  (w: string, t: Club) => `Nobody in ${t.owns} camp improved more than ${w}.`,
]
/** The ones that claim to be the best only go to the club's best. */
const SHINE_ALSO = [
  SHINE[0]!,
  SHINE[2]!,
  (w: string, t: Club) => `${upper(w)} turned heads in ${t.owns} camp.`,
  (w: string, t: Club) => `${t.plain} coaches came away impressed with ${w}.`,
]
const STRUGGLE = [
  (w: string, t: Club) => `${upper(w)} never got going in ${t.owns} camp.`,
  (w: string, t: Club) => `It was a wasted summer for ${t.plain} ${w}.`,
  (w: string, t: Club) => `${t.plain} coaches wanted more from ${w} this summer.`,
]

function injuryText(s: GameState, o: Outcome, team: Club): string {
  const { missed, of } = weeksMissed(s, o.injury!.until)
  const cost =
    of && missed >= of ? 'is out for the season'
    : missed > 1 ? `will miss the first ${missed} weeks of the season`
    : missed === 1 ? 'will miss the season opener'
    : 'should be back for the opener'
  return `${team.plain} ${who(s, o)} ${injuryPhrase(o.p.id, addDays(o.injury!.until, -o.injury!.days), campDays(o.injury!.days), o.p.position)} in camp and ${cost}.`
}

function campReport(s: GameState, camp: TrainingCampState, teams: Map<string, Outcome[]>): CampReport {
  const R = CAMP_REVIEW
  const me = s.userFranchiseId
  const name = new Map(s.franchises.map((f) => [f.id, clubOf(f)]))
  const all = [...teams].flatMap(([teamId, list]) => list.map((o) => ({ o, teamId })))
  const extra = (o: Outcome) => o.gain - o.expected
  // A star or a first-round rookie makes the news before a third-string guard who improved as much.
  const interest = (o: Outcome) => extra(o) * (o.starter ? 1.3 : 1) * (o.p.entryYear === s.clock.leagueYear ? 1.2 : 1) * (1 + o.p.fame / 100)
  const note = (kind: CampNote['kind'], text: string, x: { o: Outcome; teamId: string }): CampNote => ({ kind, text, playerId: x.o.p.id, teamId: x.teamId })
  const key = String(s.clock.leagueYear)
  const shine = (list: typeof all, n: number) => {
    const best = list.filter((x) => !x.o.injury && extra(x.o) > 0.3).sort((a, b) => interest(b.o) - interest(a.o)).slice(0, n)
    const top = new Map<string, number>()
    for (const x of all) top.set(x.teamId, Math.max(top.get(x.teamId) ?? 0, x.o.gain))
    let last: unknown = null
    return best.map((x) => {
      // Not the same words twice in a row.
      const lines = (x.o.gain >= top.get(x.teamId)! ? SHINE : SHINE_ALSO).filter((l) => l !== last)
      const line = pick(lines, x.o.p.id, 'camp', key)
      last = line
      return note('shine', line(who(s, x.o), name.get(x.teamId)!), x)
    })
  }
  const cost = (o: Outcome) => weeksMissed(s, o.injury!.until).missed
  const hurt = (list: typeof all) => list.filter((x) => x.o.injury).sort((a, b) => cost(b.o) * (b.o.starter ? 2 : 1) - cost(a.o) * (a.o.starter ? 2 : 1) || b.o.p.fame - a.o.p.fame)
  const mine = all.filter((x) => x.teamId === me)
  const others = all.filter((x) => x.teamId !== me)
  const myHurt = hurt(mine)
  // Only a man who was supposed to grow can have a wasted summer.
  const flat = mine.filter((x) => !x.o.injury && isYoung(x.o.p) && x.o.expected > 0.3 && x.o.gain < x.o.expected * 0.35).sort((a, b) => b.o.p.fame + (b.o.starter ? 20 : 0) - a.o.p.fame - (a.o.starter ? 20 : 0))
  const clubs = Math.max(1, s.franchises.filter((f) => f.id !== me).length)
  return {
    year: s.clock.leagueYear,
    plan: ownerCampPlan(s),
    leagueDifficulty: leagueDifficulty({ ...s, trainingCamp: camp }),
    own: [
      ...shine(mine, R.ownShine),
      ...flat.slice(0, R.ownStruggle).map((x) => note('struggle', pick(STRUGGLE, x.o.p.id, 'camp', key)(who(s, x.o), name.get(me)!), x)),
      ...myHurt.slice(0, R.ownInjuries).map((x) => note('injury', injuryText(s, x.o, name.get(me)!), x)),
    ],
    league: [
      ...shine(others, R.leagueShine),
      ...hurt(others).filter((x) => x.o.starter && cost(x.o) > 0).sort((a, b) => cost(b.o) * (1 + b.o.p.fame / 25) - cost(a.o) * (1 + a.o.p.fame / 25)).slice(0, R.leagueInjuries).map((x) => note('injury', injuryText(s, x.o, name.get(x.teamId)!), x)),
    ],
    hurt: myHurt.length,
    leagueHurt: Math.round((others.filter((x) => x.o.injury).length / clubs) * 10) / 10,
    missing: myHurt.filter((x) => cost(x.o) > 0).length,
  }
}
