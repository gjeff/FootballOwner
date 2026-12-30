import type { GameState } from '@/types/game'
import type { Player, PlayerAttributes, Position } from '@/types/people'
import type { Evaluator, OrganizationView, Perception } from '@/types/scouting'
import { actualPassRun, deciderOf, errorSd, evaluatorsOf, lookRng, organizationalValue, perceptionOf, reportedSkills, startersFor, viewFor } from './perception'
import { capabilities } from '../league/universe/ratings'
import { isOnePlatoon } from '../league/positions'
import { kickingView, simCoach } from '../sim/adapter'
import { ageThresholds } from '../talent/thresholds'
import { POSITION_ORDER, positionLabel, positionPairLabel } from '../league/positions'
import { latestStatsYear, seasonLine } from '../players/seasons'

// What the owner sees of his roster (Player Attributes §8): perceived values, never actual
// ratings. Value is the evaluator's Organizational Value with depth; the tail is that
// evaluator's uncertainty; notches are the other evaluators' values.

export const ATTRIBUTE_LABELS: Record<keyof PlayerAttributes, string> = {
  strength: 'strength', speed: 'speed', agility: 'agility', stamina: 'stamina', intelligence: 'football sense',
  discipline: 'discipline', durability: 'durability', throwingPower: 'arm strength', passingAccuracy: 'accuracy',
  ballCarrying: 'ball carrying', catching: 'hands', routeRunning: 'route running', runBlocking: 'run blocking',
  passBlocking: 'pass blocking', runDefense: 'run defense', passRush: 'pass rush', passCoverage: 'coverage', tackling: 'tackling',
  kickingPower: 'kicking power', kickingAccuracy: 'kicking accuracy',
}

export const EVALUATOR_LABELS: Record<Evaluator, string> = { scout: 'Scouts', gm: 'GM', coach: 'Coach' }
/** Each evaluator's color: their notch on the value line and their name on the View chips. */
export const EVALUATOR_COLORS: Record<Evaluator, string> = { scout: '#60a5fa', gm: '#f472b6', coach: '#34d399' }

export interface RosterRow {
  id: string
  name: string
  position: Position
  /** Era label for the screen ("Line", "RB/LB"). */
  positionLabel: string
  age: number
  height: string
  weight: number
  value: number
  /** Evaluation uncertainty, in value points. */
  spread: number
  others: { evaluator: Evaluator; value: number }[]
  bars: { pass: number; run: number; character: number; durability: number; fame: number }
  certainty: number
  /** On the evaluator's depth chart, one of the players who should start at his position. */
  starter: boolean
  report: string
  medical: string
  /** Factual, evaluator-independent season line (Simulation Engine §15). */
  seasonStats: string
  /** Special teams view: the duty the coach would give him ("Kicks", "Punts", "Kicks & punts"). */
  duty?: string
}

/** Which side of the ball the roster shows (Jeff, Dec 14): offense, defense or special teams. */
export type RosterSide = 'off' | 'def' | 'st'
const OFFENSE: Position[] = ['QB', 'RB', 'WR', 'TE', 'OL']
const DEFENSE: Position[] = ['DL', 'EDGE', 'LB', 'DB']

/**
 * An evaluator's opinion of a two-way player on his other side. Perceptions are kept for the
 * player as a whole (offense and defense combined), so the side view carries the same error,
 * plus a little of its own (a steady per-player draw), around that side's capability.
 */
function sidePerception(s: GameState, teamId: string, p: Player, perc: Perception, who: Evaluator): Perception {
  const c = capabilities(p)
  const combined = actualPassRun(p)
  const rng = lookRng(p.id, teamId, `side-${who}`, s.clock.leagueYear)
  const sd = errorSd(s, perc.certainty) * 0.5
  const clamp100 = (v: number) => Math.round(Math.min(100, Math.max(0, v)))
  return {
    // His report on this side is about this side.
    ...reportedSkills(s, teamId, who, { ...p, position: p.secondaryPosition ?? p.position, secondaryPosition: null }, perc),
    pass: clamp100(c.defensePass + perc.pass - combined.pass + rng.normal(0, sd)),
    run: clamp100(c.defenseRun + perc.run - combined.run + rng.normal(0, sd)),
  }
}

const feetInches = (inches: number) => `${Math.floor(inches / 12)}'${inches % 12}"`

// ---- Reports (§8): a few plain sentences in the evaluator's voice ----
// Each line has several phrasings. The pick is fixed per player and evaluator (a hash, not
// the game RNG), so a report doesn't change when the screen redraws, but players read
// differently from one another. Templates never put a verb after the attribute name, since
// some are plural ("hands").

type Phrase = (a: string, b?: string) => string
const pair = (two: Phrase, one: Phrase): Phrase => (a, b) => (b ? two(a, b) : one(a))

const STRENGTHS: Record<Evaluator, Phrase[]> = {
  scout: [
    pair((a, b) => `Shows ${a} and ${b}.`, (a) => `Shows ${a}.`),
    pair((a, b) => `Our reports like his ${a} and ${b}.`, (a) => `Our reports like his ${a}.`),
    pair((a, b) => `Stands out for ${a}. Good ${b}, too.`, (a) => `Stands out for ${a}.`),
    pair((a, b) => `Grades well on ${a} and ${b}.`, (a) => `Grades well on ${a}.`),
  ],
  coach: [
    pair((a, b) => `Gives us ${a} and ${b}.`, (a) => `Gives us ${a}.`),
    pair((a, b) => `We lean on his ${a}, with some ${b} besides.`, (a) => `We lean on his ${a}.`),
    pair((a, b) => `You notice his ${a} right away. Good ${b}, too.`, (a) => `You notice his ${a} right away.`),
    pair((a, b) => `Real ${a} on the practice field, with some ${b} to go with it.`, (a) => `Real ${a} on the practice field.`),
  ],
  gm: [
    pair((a, b) => `Brings ${a} and ${b}.`, (a) => `Brings ${a}.`),
    pair((a, b) => `We value his ${a} and ${b}.`, (a) => `We value his ${a}.`),
    pair((a, b) => `We brought him in for his ${a}, and got some ${b} besides.`, (a) => `We brought him in for his ${a}.`),
    pair((a, b) => `Solid ${a}, useful ${b}.`, (a) => `Solid ${a}.`),
  ],
}
const WEAKNESS: Record<Evaluator, Phrase[]> = {
  scout: [(w) => `Question marks about his ${w}.`, (w) => `Needs to show more ${w}.`, (w) => `The weak spot is his ${w}.`],
  coach: [(w) => `Needs work on his ${w}.`, (w) => `We're still working on his ${w}.`, (w) => `Could use more ${w}.`],
  gm: [(w) => `Concerns about his ${w}.`, (w) => `Held back by his ${w}.`, (w) => `We'd like more ${w}.`],
}
/**
 * The same phrases, in the same places, for a man who isn't on the owner's roster (Jeff, Dec 30):
 * "We brought him in for his speed" about another club's player reads as if he had been ours.
 */
const OUTSIDE_STRENGTHS: Record<Evaluator, Phrase[]> = {
  scout: STRENGTHS.scout,
  coach: [
    pair((a, b) => `Would give us ${a} and ${b}.`, (a) => `Would give us ${a}.`),
    pair((a, b) => `You have to plan for his ${a}, and there's some ${b} besides.`, (a) => `You have to plan for his ${a}.`),
    STRENGTHS.coach[2]!,
    pair((a, b) => `Real ${a}, with some ${b} to go with it.`, (a) => `Real ${a}.`),
  ],
  gm: [
    STRENGTHS.gm[0]!,
    pair((a, b) => `I like his ${a} and ${b}.`, (a) => `I like his ${a}.`),
    pair((a, b) => `If we went after him, it would be for his ${a}. There's some ${b} besides.`, (a) => `If we went after him, it would be for his ${a}.`),
    STRENGTHS.gm[3]!,
  ],
}
const OUTSIDE_WEAKNESS: Record<Evaluator, Phrase[]> = {
  scout: WEAKNESS.scout,
  coach: [WEAKNESS.coach[0]!, (w) => `He'd still have to work on his ${w}.`, WEAKNESS.coach[2]!],
  gm: [WEAKNESS.gm[0]!, WEAKNESS.gm[1]!, (w) => `I'd want to see more ${w}.`],
}
const GOOD_CHARACTER = ['A good influence.', 'Teammates follow his lead.', 'Sets the right example.', 'Never any trouble.']
const POOR_CHARACTER = ['Character is a worry.', 'Can be a handful.', 'Questions about his attitude.', 'Needs watching off the field.']
const FRAGILE = ['Medical flags him as fragile.', 'The trainers worry about his health.', 'Has trouble staying healthy.']
const UNKNOWN: Record<Evaluator, string[]> = {
  scout: ['Limited look so far.', "We'd like to see more of him."],
  coach: ['Still getting to know him.', "Hasn't been here long enough to say much more."],
  gm: ['Still getting to know him.', 'Too early to say much more.'],
}

/** Stable small hash, so the same player and evaluator always get the same phrasing. */
function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

/** A short report from the cached strengths, voiced by the evaluator (§8). `unfamiliar` marks
 *  a player the evaluator knows clearly less well than the rest of the roster; when everyone
 *  is still uncertain, nobody gets the line. `own`: whether he is on the owner's roster. */
export function reportText(who: Evaluator, perc: Perception, v: OrganizationView, playerId: string, unfamiliar = false, own = true): string {
  const pick = <T>(list: T[], salt: string) => list[hash(`${playerId}|${who}|${salt}`) % list.length]!
  const [a, b] = perc.strengths.map((k) => ATTRIBUTE_LABELS[k])
  const parts = a ? [pick((own ? STRENGTHS : OUTSIDE_STRENGTHS)[who], 's')(a, b)] : []
  if (perc.weakness) parts.push(pick((own ? WEAKNESS : OUTSIDE_WEAKNESS)[who], 'w')(ATTRIBUTE_LABELS[perc.weakness]))
  if (perc.character >= 70) parts.push(pick(GOOD_CHARACTER, 'c'))
  else if (perc.character <= 30) parts.push(pick(POOR_CHARACTER, 'c'))
  if (v.durability <= 40) parts.push(pick(FRAGILE, 'd'))
  if (unfamiliar) parts.push(pick(UNKNOWN[own ? who : 'scout'], 'u'))
  return parts.join(' ')
}

/** Durability, then age once it starts to tell: players lose ground each year past their
 *  position's Decline Age (development.ts), physical attributes and durability first. */
function medicalText(v: OrganizationView, age: number, declineAge: number): string {
  const d = v.durability >= 70 ? 'Very durable' : v.durability >= 55 ? 'Durable' : v.durability >= 40 ? 'Some wear' : 'Injury prone'
  const aging = age > declineAge ? ' Age is catching up with him; expect him to lose a step each year.' : age === declineAge ? ' At the end of his prime.' : ''
  return `${d}.${aging} Medical confidence ${v.medicalCertainty >= 60 ? 'high' : v.medicalCertainty >= 35 ? 'moderate' : 'low'}.`
}


/**
 * The player's latest season, regular season only: this year's once a regular-season game has
 * been played, otherwise last year's, so the Start of League Year still shows last season
 * (Jeff, Dec 12). The few lines that matter for him.
 */
export function seasonStatsText(s: GameState, playerId: string): string {
  const year = latestStatsYear(s)
  if (year === null) return 'No games played yet.'
  const line = seasonLine(s, playerId, year)?.regular
  if (!line || !Object.keys(line).length) return `${year}: did not play.`
  const n = (k: keyof typeof line) => line[k] ?? 0
  const parts: string[] = [`${year}: ${n('gp')} GP${n('gs') ? `, ${n('gs')} GS` : ''}`]
  if (n('passAtt')) parts.push(`${n('passComp')}/${n('passAtt')} passing, ${n('passYds')} yds, ${n('passTd')} TD, ${n('passInt')} INT`)
  if (n('rushAtt')) parts.push(`${n('rushAtt')} rushes, ${n('rushYds')} yds (${(n('rushYds') / n('rushAtt')).toFixed(1)}), ${n('rushTd')} TD`)
  if (n('rec')) parts.push(`${n('rec')} catches, ${n('recYds')} yds, ${n('recTd')} TD`)
  if (n('tackles')) parts.push(`${n('tackles')} tackles${n('tfl') ? ` (${n('tfl')} for loss)` : ''}${n('sacks') ? `, ${n('sacks')} sacks` : ''}`)
  if (n('int')) parts.push(`${n('int')} INT`)
  if (n('fga') || n('convKickAtt')) parts.push(`FG ${n('fgm')}/${n('fga')}${n('convKickAtt') ? `, conversions ${n('convKickMade')}/${n('convKickAtt')}` : ''}`)
  if (n('punts')) parts.push(`${n('punts')} punts, ${(n('puntGross') / n('punts')).toFixed(1)} avg`)
  if (n('kr') + n('pr')) parts.push(`${n('kr') + n('pr')} returns, ${n('krYds') + n('prYds')} yds`)
  if (n('fumblesLost')) parts.push(`${n('fumblesLost')} fumbles lost`)
  if (parts.length === 1) parts.push(`${n('snapsOff') + n('snapsDef') + n('snapsSt')} snaps`)
  return parts.join(' · ')
}

/**
 * The franchise's roster as its chosen evaluator sees it, grouped by position, best first.
 * `side`: offense is every player at his own position in one-platoon football (the whole roster
 * plays both ways) and the offensive players in two-platoon football; defense is every player at
 * his defensive position in one-platoon football (his other side, sidePerception) and the
 * defensive players in two-platoon football; special teams ranks the coach's view of kicking.
 */
export function rosterRows(s: GameState, teamId: string, who: Evaluator = 'coach', side: RosterSide = 'off'): RosterRow[] {
  const views = { ...s.scouting.views[teamId] }
  const available = evaluatorsOf(s, teamId)
  const primary = available.includes(who) ? who : deciderOf(s, teamId)
  const rows: RosterRow[] = []
  // The primary evaluator's typical certainty across this roster, for spotting the players he
  // knows clearly less well than the rest.
  const team = s.players.filter((p) => p.teamId === teamId)
  const sorted = team.map((p) => perceptionOf((views[p.id] = viewFor(s, views, teamId, p, true)), primary).certainty).sort((x, y) => x - y)
  const typical = sorted[Math.floor(sorted.length / 2)] ?? 0
  if (side === 'st') return kickingRows(s, teamId, team, views, primary, typical)
  const twoWay = side === 'def' && isOnePlatoon(s)
  const positionOf = (p: Player): Position => (twoWay ? (p.secondaryPosition ?? p.position) : p.position)
  const include = (p: Player) => (twoWay || isOnePlatoon(s) ? true : (side === 'off' ? OFFENSE : DEFENSE).includes(p.position))
  // On his other side a player is judged as if he played there.
  const at = (p: Player): Player => (twoWay ? { ...p, position: positionOf(p) } : p)
  const viewAt = (p: Player, ev: Evaluator): OrganizationView => {
    const v = views[p.id]!
    if (!twoWay) return v
    const perc = v[ev]
    return perc ? { ...v, [ev]: sidePerception(s, teamId, p, perc, ev) } : v
  }
  for (const position of POSITION_ORDER) {
    const here = team.filter((p) => include(p) && positionOf(p) === position)
    if (!here.length) continue
    const declineAge = ageThresholds(s, position).decline
    const scored = (ev: Evaluator) =>
      here
        .map((p) => ({ p, v: organizationalValue(s, teamId, at(p), viewAt(p, ev), ev) }))
        .sort((a, b) => b.v - a.v)
        .map((x, depth) => ({ p: x.p, depth, value: organizationalValue(s, teamId, at(x.p), viewAt(x.p, ev), ev, depth) }))
    const main = scored(primary)
    const others = available.filter((e) => e !== primary).map((e) => ({ e, values: new Map(scored(e).map((x) => [x.p.id, x.value])) }))
    for (const { p, value, depth } of main) {
      const r = row(s, teamId, p, viewAt(p, primary), primary, value, others.map((o) => ({ evaluator: o.e, value: o.values.get(p.id)! })), declineAge, typical)
      rows.push({ ...r, ...(twoWay ? { position, positionLabel: positionLabel(s, position) } : {}), starter: depth < startersFor(s)[position] })
    }
  }
  return rows
}

/** Special teams (Jeff, Dec 14): specialists and the best kickers on the roster, by the coach's practice view (the one the engine picks kickers by). */
function kickingRows(s: GameState, teamId: string, team: Player[], views: Record<string, OrganizationView>, who: Evaluator, typical: number): RosterRow[] {
  const evaluation = simCoach(s, teamId).evaluation
  const ranked = team.map((p) => ({ p, kick: kickingView(s, teamId, p, evaluation) })).sort((a, b) => b.kick - a.kick)
  const specialists = ranked.filter((x) => x.p.position === 'K' || x.p.position === 'P')
  // Who does what: a K place-kicks and a P punts when there are specialists; otherwise the best kicker does both.
  const placeKicker = (specialists.find((x) => x.p.position === 'K') ?? ranked.find((x) => x.p.position !== 'P'))?.p.id
  const punter = (specialists.find((x) => x.p.position === 'P') ?? ranked.find((x) => x.p.position !== 'K'))?.p.id
  // The specialists, and only when a job has none, whoever would do it (Jeff, Dec 14), shown as
  // the job with his own position: "K (LB)", "P (DB)", or "K/P (LB)" when one man does both.
  const standIns = ranked.filter((x) => x.p.position !== 'K' && x.p.position !== 'P' && (x.p.id === placeKicker || x.p.id === punter))
  const shown = [...specialists, ...standIns].sort((a, b) => b.kick - a.kick)
  return shown.map(({ p, kick }) => {
    const duty = p.id === placeKicker && p.id === punter ? 'Kicks & punts' : p.id === placeKicker ? 'Kicks' : p.id === punter ? 'Punts' : undefined
    const r = row(s, teamId, p, views[p.id]!, who, kick, [], ageThresholds(s, p.position).decline, typical)
    const job = p.id === placeKicker && p.id === punter ? 'K/P' : p.id === placeKicker ? 'K' : 'P'
    const label = p.position === 'K' || p.position === 'P' ? r.positionLabel : `${job} (${r.positionLabel})`
    return { ...r, positionLabel: label, value: Math.round(kick), duty, starter: !!duty }
  })
}

/**
 * One player as a franchise's evaluator sees him, wherever he is (a free agent, a renewal, a cut):
 * Organizational Value without depth, the other evaluators' notches, the report and medical view.
 */
export function playerRow(s: GameState, teamId: string, p: Player, who: Evaluator = deciderOf(s, teamId)): RosterRow {
  const views = { ...s.scouting.views[teamId] }
  const v = (views[p.id] = viewFor(s, views, teamId, p, p.teamId === teamId))
  const available = evaluatorsOf(s, teamId)
  const primary = available.includes(who) ? who : deciderOf(s, teamId)
  const others = available.filter((e) => e !== primary && v[e]).map((e) => ({ evaluator: e, value: organizationalValue(s, teamId, p, v, e) }))
  const value = organizationalValue(s, teamId, p, v, primary)
  return { ...row(s, teamId, p, v, primary, value, others, ageThresholds(s, p.position).decline, 0), starter: false }
}

function row(s: GameState, teamId: string, p: Player, v: OrganizationView, who: Evaluator, value: number, others: RosterRow['others'], declineAge: number, typicalCertainty: number): Omit<RosterRow, 'starter'> {
  const perc = perceptionOf(v, who)
  const age = s.clock.leagueYear - p.birthYear
  return {
    id: p.id,
    name: `${p.firstName} ${p.lastName}`,
    position: p.position,
    positionLabel: positionPairLabel(s, p.position, p.secondaryPosition),
    age,
    height: feetInches(p.heightInches),
    weight: p.weightPounds,
    value: Math.round(value),
    spread: Math.round(errorSd(s, perc.certainty) * 10) / 10,
    others: others.map((o) => ({ ...o, value: Math.round(o.value) })),
    bars: { pass: perc.pass, run: perc.run, character: perc.character, durability: v.durability, fame: p.fame },
    certainty: perc.certainty,
    report: reportText(who, reportedSkills(s, teamId, who, p, perc), v, p.id, perc.certainty < 30 && perc.certainty <= typicalCertainty - 10, p.teamId === teamId),
    medical: medicalText(v, age, declineAge),
    seasonStats: seasonStatsText(s, p.id),
  }
}
