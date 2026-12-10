import type { GameState } from '@/types/game'
import type { Player, PlayerAttributes, Position } from '@/types/people'
import type { Evaluator, OrganizationView, Perception } from '@/types/scouting'
import { STARTERS } from '@/data/scouting'
import { deciderOf, errorSd, evaluatorsOf, organizationalValue, perceptionOf, viewFor } from './perception'

// What the owner sees of his roster (Player Attributes §8): perceived values, never actual
// ratings. Value is the evaluator's Organizational Value with depth; the tail is that
// evaluator's uncertainty; notches are the other evaluators' values.

export const ATTRIBUTE_LABELS: Record<keyof PlayerAttributes, string> = {
  strength: 'strength', speed: 'speed', agility: 'agility', stamina: 'stamina', intelligence: 'football sense',
  discipline: 'discipline', durability: 'durability', throwingPower: 'arm strength', passingAccuracy: 'accuracy',
  ballCarrying: 'ball carrying', catching: 'hands', routeRunning: 'route running', runBlocking: 'run blocking',
  passBlocking: 'pass blocking', runDefense: 'run defense', passRush: 'pass rush', passCoverage: 'coverage', tackling: 'tackling',
}

export const EVALUATOR_LABELS: Record<Evaluator, string> = { scout: 'Scouts', gm: 'GM', coach: 'Coach' }

export interface RosterRow {
  id: string
  name: string
  position: Position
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
}

const feetInches = (inches: number) => `${Math.floor(inches / 12)}'${inches % 12}"`

/** A short report from the cached strengths, voiced by the evaluator (§8). */
export function reportText(who: Evaluator, perc: Perception, v: OrganizationView): string {
  const [a, b] = perc.strengths.map((k) => ATTRIBUTE_LABELS[k])
  const weak = perc.weakness ? ATTRIBUTE_LABELS[perc.weakness] : null
  const lead = { scout: 'Shows', coach: 'Gives us', gm: 'Brings' }[who]
  let text = `${lead} ${a}${b ? ` and ${b}` : ''}.`
  if (weak) text += ` ${who === 'coach' ? 'Needs work on' : 'Concerns about his'} ${weak}.`
  if (perc.character >= 70) text += ' A good influence.'
  else if (perc.character <= 30) text += ' Character is a worry.'
  if (v.durability <= 40) text += ' Medical flags him as fragile.'
  if (perc.certainty < 30) text += who === 'scout' ? ' Limited look so far.' : ' Still getting to know him.'
  return text
}

function medicalText(v: OrganizationView): string {
  const d = v.durability >= 70 ? 'Very durable' : v.durability >= 55 ? 'Durable' : v.durability >= 40 ? 'Some wear' : 'Injury prone'
  return `${d}. Medical confidence ${v.medicalCertainty >= 60 ? 'high' : v.medicalCertainty >= 35 ? 'moderate' : 'low'}.`
}

const POSITION_ORDER: Position[] = ['QB', 'HB', 'FB', 'E', 'T', 'G', 'C']

/** The franchise's roster as its chosen evaluator sees it, grouped by position, best first. */
export function rosterRows(s: GameState, teamId: string, who: Evaluator = 'coach'): RosterRow[] {
  const views = { ...s.scouting.views[teamId] }
  const available = evaluatorsOf(s, teamId)
  const primary = available.includes(who) ? who : deciderOf(s, teamId)
  const rows: RosterRow[] = []
  for (const position of POSITION_ORDER) {
    const here = s.players.filter((p) => p.teamId === teamId && p.position === position)
    const scored = (ev: Evaluator) =>
      here
        .map((p) => ({ p, v: organizationalValue(s, teamId, p, (views[p.id] = viewFor(s, views, teamId, p, true)), ev) }))
        .sort((a, b) => b.v - a.v)
        .map((x, depth) => ({ p: x.p, depth, value: organizationalValue(s, teamId, x.p, views[x.p.id]!, ev, depth) }))
    const main = scored(primary)
    const others = available.filter((e) => e !== primary).map((e) => ({ e, values: new Map(scored(e).map((x) => [x.p.id, x.value])) }))
    for (const { p, value, depth } of main)
      rows.push({ ...row(s, p, views[p.id]!, primary, value, others.map((o) => ({ evaluator: o.e, value: o.values.get(p.id)! }))), starter: depth < STARTERS[position] })
  }
  return rows
}

function row(s: GameState, p: Player, v: OrganizationView, who: Evaluator, value: number, others: RosterRow['others']): Omit<RosterRow, 'starter'> {
  const perc = perceptionOf(v, who)
  return {
    id: p.id,
    name: `${p.firstName} ${p.lastName}`,
    position: p.position,
    age: s.clock.leagueYear - p.birthYear,
    height: feetInches(p.heightInches),
    weight: p.weightPounds,
    value: Math.round(value),
    spread: Math.round(errorSd(s, perc.certainty) * 10) / 10,
    others: others.map((o) => ({ ...o, value: Math.round(o.value) })),
    bars: { pass: perc.pass, run: perc.run, character: perc.character, durability: v.durability, fame: p.fame },
    certainty: perc.certainty,
    report: reportText(who, perc, v),
    medical: medicalText(v),
  }
}
