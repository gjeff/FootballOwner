import { getEra } from '@/data/eras'
import type { GameState, TeamSettings } from '@/types/game'
import type { Player, Position } from '@/types/people'
import { buildOptions } from '../league/difficulty'
import { createNewGame } from '../league/newGame'
import { positionLabel } from '../league/positions'
import { footballCapability } from '../league/universe/ratings'
import { isAvailable, today } from '../league/availability'
import { actualPassRun, deciderOf, startersFor, valueParts, viewFor, type ValueParts } from '../scouting/perception'
import { openBook, pricing, selfWorth, valueOf } from '../acquisition/pricing'
import { acquisitionFor, positionsOf, regularTemplate } from '../acquisition/contracts'
import { ACQUISITION_DECISION, resolveAcquisition } from '../acquisition/market'
import { isProspect } from '../acquisition/draft'
import { decisionView, tradeDecisionView } from '../acquisition/view'
import { hireStaffAsSuggested, nextPhase } from '../testSupport'

// DEV ONLY: the Roster Lab (Jeff, Dec 18). A brand-new league's first offseason run twice on the
// same league, same staff and same players, once per set of Team Settings, so the effect of the
// settings on the GM's board, the owner's options and the roster he ends up with can be seen and
// compared before and after valuation changes. Shows ACTUAL ratings beside perceptions: never
// for the game's own screens. Nothing here is saved.

export interface LabSettings {
  offense: number
  defense: number
  specialTeams: number
  offensivePhilosophy: number
  defensivePhilosophy: number
  winNowVsFuture: number
  depthVsStarPower: number
  scoutingBudget: number
  coachingSupportBudget: number
  playerCompensation: number
}

export interface LabConfig {
  startYear: number
  seed: number
  teamCount: number
  /** Foundation picks the owner makes by taking his GM's choice, before Fill out the Roster (at least 2). */
  ownerPicks: number
}

export interface BoardRow {
  id: string
  name: string
  position: string
  age: number
  /** Actual football capability (hidden in the game). */
  actual: number
  parts: ValueParts
  /** The value the market uses (the franchise's book), which is parts.total without depth. */
  value: number
  /** What he believes he is worth, per year: the market's order. */
  asking: number
}

export interface LabOption {
  name: string
  position: string
  value: number
  actual: number
  salary: number
  years: number
  suggested: boolean
  tags: string[]
}

export interface LabPick {
  n: number
  name: string
  position: string
  /** His value to the owner's GM when offered, and once on the roster. */
  before: number
  after: number
  actual: number
  salary: number
  /** Positions of the options shown with him, the chosen one first. */
  options: string
}

export interface LabPositionRow {
  position: string
  count: number
  starters: number
  /** Average actual capability of the owner's starters, and the league's median team. */
  mine: number
  league: number
  /** 1 = best starters at the position in the league. */
  rank: number
  /** The league's average salary at the position, as a multiple of its average salary overall. */
  pay: number
}

export interface LabUnitRow {
  unit: string
  /** Average rank of the owner's starters across the unit's positions (1 = best). */
  rank: number
  /** Starters' actual Pass and Run, owner vs league median team. */
  pass: number
  passLeague: number
  run: number
  runLeague: number
}

export interface LabResult {
  settings: LabSettings
  board: BoardRow[]
  firstOptions: LabOption[]
  picks: LabPick[]
  positions: LabPositionRow[]
  units: LabUnitRow[]
  payroll: number
  payrollRank: number
  /** Trades the GM brought him after Free Agency ("weakest starting spot"). */
  gmTrades: string[]
  teams: number
}

export interface MarketRow {
  rank: number
  name: string
  position: string
  actual: number
  asking: number
}

const OFFENSE: Position[] = ['QB', 'RB', 'WR', 'TE', 'OL']
const DEFENSE: Position[] = ['DL', 'EDGE', 'LB', 'DB']
const SPECIAL: Position[] = ['K', 'P']

/** The league's starting Team Settings for a year, as lab settings. */
export function labDefaults(s: GameState): LabSettings {
  const f = s.franchises.find((x) => x.id === s.userFranchiseId)!
  const t = f.settings
  return {
    offense: t.allocation.offense, defense: t.allocation.defense, specialTeams: t.allocation.specialTeams,
    offensivePhilosophy: t.offensivePhilosophy, defensivePhilosophy: t.defensivePhilosophy,
    winNowVsFuture: t.winNowVsFuture, depthVsStarPower: t.depthVsStarPower,
    scoutingBudget: t.scoutingBudget, coachingSupportBudget: t.coachingSupportBudget,
    playerCompensation: s.finances[f.id]?.policies.playerCompensation ?? 50,
  }
}

/** The shared starting point: a brand-new league with the owner's staff hired as suggested. */
export function labBase(cfg: LabConfig): GameState {
  const era = getEra(cfg.startYear)
  const s = createNewGame({
    startYear: era.year, cityId: era.cityIds[0]!, teamLocationName: 'Lab', leagueName: 'Roster Lab', teamCount: cfg.teamCount,
    leagueType: 'new', options: buildOptions('normal', era),
  }, cfg.seed)
  return hireStaffAsSuggested(s)
}

function withSettings(s: GameState, x: LabSettings): GameState {
  const total = Math.max(1, x.offense + x.defense + x.specialTeams)
  const offense = Math.round((100 * x.offense) / total)
  const defense = Math.round((100 * x.defense) / total)
  const settings: TeamSettings = {
    allocation: { offense, defense, specialTeams: 100 - offense - defense },
    offensivePhilosophy: x.offensivePhilosophy, defensivePhilosophy: x.defensivePhilosophy,
    winNowVsFuture: x.winNowVsFuture, depthVsStarPower: x.depthVsStarPower,
    scoutingBudget: x.scoutingBudget, coachingSupportBudget: x.coachingSupportBudget,
  }
  const id = s.userFranchiseId
  const fin = s.finances[id]!
  return {
    ...s,
    franchises: s.franchises.map((f) => (f.id === id ? { ...f, settings } : f)),
    finances: { ...s.finances, [id]: { ...fin, policies: { ...fin.policies, playerCompensation: x.playerCompensation } } },
  }
}

const fullName = (p: Player) => `${p.firstName} ${p.lastName}`
const ownerDecision = (s: GameState) => s.decisions.find((d) => d.kind === ACQUISITION_DECISION && d.refs.franchiseId === s.userFranchiseId)

/** The market's order for a brand-new league's first Free Agency: what each player thinks he's worth (same for any settings). */
export function marketOrder(base: GameState, n = 25): MarketRow[] {
  const s = { ...base, clock: { ...base.clock, phase: 'FreeAgency' as const } }
  const pr = pricing(s)
  return s.players.filter((p) => !p.teamId && !isProspect(s, p))
    .map((p) => ({ p, w: selfWorth(s, pr, p) }))
    .sort((a, b) => b.w - a.w)
    .slice(0, n)
    .map((x, i) => ({ rank: i + 1, name: fullName(x.p), position: positionLabel(s, x.p.position), actual: Math.round(footballCapability(x.p)), asking: Math.round(x.w) }))
}

/** Starters' actual quality by position for every franchise, best first. */
function startersByTeam(s: GameState, pos: Position): Map<string, Player[]> {
  const n = startersFor(s)[pos]
  const at = today(s)
  const out = new Map<string, Player[]>()
  for (const f of s.franchises) {
    out.set(f.id, s.players.filter((p) => p.teamId === f.id && p.position === pos && isAvailable(p, at)).sort((a, b) => footballCapability(b) - footballCapability(a)).slice(0, n))
  }
  return out
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)
const median = (xs: number[]) => {
  const v = [...xs].sort((a, b) => a - b)
  return v.length ? v[Math.floor(v.length / 2)]! : 0
}

/** One run of the first offseason with these settings: Free Agency (his picks, then his GM), the trade window, the Draft, to the Preseason. */
export function runScenario(base: GameState, cfg: LabConfig, settings: LabSettings): LabResult {
  // Settings are in place before the year moves on, as if he had set them at the Start of League Year.
  let s = nextPhase(withSettings(base, settings))
  const owner = s.userFranchiseId

  // The GM's board as Free Agency opens: every free agent through his eyes, best first.
  const book = openBook(s, owner, Infinity)
  const pr = pricing(s)
  const views = { ...s.scouting.views[owner] }
  const who = deciderOf(s, owner)
  const board = s.players.filter((p) => !p.teamId && !isProspect(s, p))
    .map((p) => ({ p, value: valueOf(s, book, p) }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 25)
    .map(({ p, value }): BoardRow => ({
      id: p.id, name: fullName(p), position: positionLabel(s, p.position), age: s.clock.leagueYear - p.birthYear,
      actual: footballCapability(p), parts: valueParts(s, owner, p, viewFor(s, views, owner, p), who), value, asking: Math.round(selfWorth(s, pr, p)),
    }))

  const option = (d: NonNullable<ReturnType<typeof ownerDecision>>) =>
    (decisionView(s, d)?.cards ?? []).filter((c) => c.row).map((c): LabOption => {
      const p = s.players.find((x) => x.id === c.playerId)!
      return { name: c.row!.name, position: c.row!.positionLabel, value: c.row!.value, actual: footballCapability(p), salary: c.salary, years: c.years, suggested: c.suggested, tags: [...c.pros, ...c.cons.map((x) => `−${x}`)] }
    })
  const first = ownerDecision(s)
  const firstOptions = first ? option(first) : []

  // He takes his GM's pick for his foundation players, then lets the GM fill out the roster.
  const picks: LabPick[] = []
  for (let n = 1; n <= 200; n++) {
    const d = ownerDecision(s)
    if (!d || typeof d.refs.founding !== 'string') break
    const want = n <= Math.max(2, cfg.ownerPicks)
    if (!want && d.refs.canSkip === 'yes') {
      s = resolveAcquisition(s, d.id, null)
      break
    }
    const id = String(d.refs.suggestedId || acquisitionFor(s).offers[d.id]?.[0]?.playerId || '')
    const shown = option(d)
    const p = s.players.find((x) => x.id === id)!
    const before = valueOf(s, openBook(s, owner, Infinity), p)
    const salary = acquisitionFor(s).offers[d.id]?.find((o) => o.playerId === id)?.salary ?? 0
    s = resolveAcquisition(s, d.id, id)
    const after = valueOf(s, openBook(s, owner, Infinity), s.players.find((x) => x.id === id)!)
    const chosen = shown.find((o) => o.suggested)
    picks.push({
      n, name: fullName(p), position: positionLabel(s, p.position), before, after, actual: footballCapability(p), salary,
      options: [chosen, ...shown.filter((o) => o !== chosen)].filter(Boolean).map((o) => o!.position).join(', '),
    })
  }

  // End of Free Agency: the market finishes, then the trade window (his GM may bring trades).
  s = nextPhase(s)
  const item = (i: { label: string; row: { positionLabel: string } | null }) => (i.row ? `${i.row.positionLabel} ${i.label}` : i.label)
  const gmTrades = s.decisions.filter((d) => d.kind === 'tradeOffer' && d.refs.franchiseId === owner)
    .flatMap((d) => (tradeDecisionView(s, d)?.deals ?? []).map((x) => `${d.refs.source === 'gm' ? 'GM' : 'Offer'}: give ${x.give.map(item).join(', ')} · get ${x.get.map(item).join(', ')}`))
  // The Draft, his GM's pick every time; then on to the Preseason, where every franchise's
  // required roster is filled before anyone plays (what the lab reports).
  for (let guard = 0; guard < 6 && s.clock.phase !== 'Preseason'; guard++) s = nextPhase(s)

  const contracted = s.players.filter((p) => p.teamId && p.contract)
  const leaguePay = avg(contracted.map((p) => p.contract!.salary)) || 1
  const positions: LabPositionRow[] = positionsOf(regularTemplate(s)).map(([pos]) => {
    const byTeam = startersByTeam(s, pos)
    const scores = s.franchises.map((f) => ({ id: f.id, q: avg((byTeam.get(f.id) ?? []).map(footballCapability)) })).sort((a, b) => b.q - a.q)
    const mine = scores.find((x) => x.id === owner)!
    return {
      position: positionLabel(s, pos),
      count: s.players.filter((p) => p.teamId === owner && p.position === pos).length,
      starters: startersFor(s)[pos],
      mine: mine.q, league: median(scores.map((x) => x.q)), rank: scores.indexOf(mine) + 1,
      pay: avg(contracted.filter((p) => p.position === pos).map((p) => p.contract!.salary)) / leaguePay,
    }
  })
  const units = ([['Offense', OFFENSE], ['Defense', DEFENSE], ['Special teams', SPECIAL]] as const).map(([unit, list]): LabUnitRow | null => {
    const present = list.filter((pos) => positionsOf(regularTemplate(s)).some(([x]) => x === pos))
    if (!present.length) return null
    const ranks = present.map((pos) => positions.find((r) => r.position === positionLabel(s, pos))?.rank ?? 0)
    const team = (id: string) => present.flatMap((pos) => startersByTeam(s, pos).get(id) ?? []).map(actualPassRun)
    const passRun = (id: string) => {
      const xs = team(id)
      return { pass: avg(xs.map((x) => x.pass)), run: avg(xs.map((x) => x.run)) }
    }
    const all = s.franchises.map((f) => passRun(f.id))
    const mine = passRun(owner)
    return { unit, rank: avg(ranks), pass: mine.pass, passLeague: median(all.map((x) => x.pass)), run: mine.run, runLeague: median(all.map((x) => x.run)) }
  }).filter((u): u is LabUnitRow => u !== null)
  const payrolls = s.franchises.map((f) => ({ id: f.id, total: s.players.filter((p) => p.teamId === f.id).reduce((t, p) => t + (p.contract?.salary ?? 0), 0) })).sort((a, b) => b.total - a.total)
  const mine = payrolls.find((x) => x.id === owner)!
  return { settings, board, firstOptions, picks, positions, units, payroll: mine.total, payrollRank: payrolls.indexOf(mine) + 1, gmTrades, teams: s.franchises.length }
}

/** Start years that can found a brand-new league. */
export const LAB_YEARS = [1890, 1920, 1933, 1966, 1983, 2026]
export const labTeamCount = (year: number) => getEra(year).teams.default
