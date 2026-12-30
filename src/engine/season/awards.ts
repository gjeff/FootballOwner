import { AWARD_FAME, AWARD_ORDER, AWARD_TITLES, AWARDS } from '@/data/awards'
import { STARTERS, STARTERS_TWO_PLATOON } from '@/data/scouting'
import type { AllProPick, AllProSlot, AwardId, AwardWinner, SeasonAwards } from '@/types/awards'
import type { GameState } from '@/types/game'
import type { Coach, Player, Position } from '@/types/people'
import { fireEvent } from '../events/engine'
import { isOnePlatoon } from '../league/positions'
import { teamFullName, teamNickname } from '../league/teamNames'
import { capabilities } from '../league/universe/ratings'
import type { StatKey, StatLine } from '../sim/types'
import { fameGain } from './playerOfMonth'
import { defenseScore, offenseScore, overallScore, overallText } from './playersOfGame'

// Season awards and All-Pro teams (Jeff, Dec 29), chosen when the season is over, from the
// regular season. Everything is worked out from what the save already keeps: the season's stat
// lines, last year's lines (Comeback Player), the standings, and who actually played (coaches).
// Only the winners are kept, with why they won for the latest season.

const v = (l: StatLine | undefined, k: StatKey) => l?.[k] ?? 0
const OFFENSE: Position[] = ['QB', 'RB', 'WR', 'TE', 'OL']
const DEFENSE: Position[] = ['DL', 'EDGE', 'LB', 'DB']
const SKILL: Position[] = ['QB', 'RB', 'WR', 'TE']
const average = (xs: number[]) => (xs.length ? xs.reduce((t, x) => t + x, 0) / xs.length : 0)
const spread = (xs: number[]) => {
  const m = average(xs)
  return Math.sqrt(average(xs.map((x) => (x - m) ** 2))) || 1
}

// ---- What a season was worth ----

function blockingScore(l: StatLine): number {
  const B = AWARDS.blocking
  return v(l, 'blockOpps') * B.perBlock + v(l, 'perfContrib') * B.perContribution - v(l, 'sacksAllowed') * B.perSackAllowed - v(l, 'penalties') * B.perPenalty
}

/** His season's work at his own job, in points. Comparable only within a position. */
export function positionScore(position: Position, l: StatLine, twoWay: boolean): number {
  const offense = position === 'OL' ? blockingScore(l) : offenseScore(l) + (position === 'TE' ? AWARDS.tightEndBlocking * blockingScore(l) : 0)
  if (twoWay) return offense + defenseScore(l)
  return DEFENSE.includes(position) ? defenseScore(l) : offense
}

/** A typical starter's season at each position, so positions can be compared. */
export function typicalSeason(lines: { position: Position; line: StatLine }[], teams: number, twoWay: boolean): Map<Position, number> {
  const starters = twoWay ? STARTERS : STARTERS_TWO_PLATOON
  const by = new Map<Position, number[]>()
  for (const x of lines) by.set(x.position, [...(by.get(x.position) ?? []), positionScore(x.position, x.line, twoWay)])
  return new Map([...by].map(([p, xs]) => [p, Math.max(1, average(xs.sort((a, b) => b - a).slice(0, teams * starters[p])))]))
}

interface Entry {
  p: Player
  teamId: string
  line: StatLine
  /** Against a typical starter at his position: 1 is typical. */
  index: number
}

// ---- The kicking game, against a league-average man given the same chances ----

export interface SpecialRates { fg: number; net: number; kr: number; pr: number }
export function specialRates(lines: StatLine[]): SpecialRates {
  const sum = (k: StatKey) => lines.reduce((t, l) => t + v(l, k), 0)
  const rate = (a: StatKey, b: StatKey) => (sum(b) ? sum(a) / sum(b) : 0)
  return { fg: rate('fgm', 'fga'), net: rate('puntNet', 'punts'), kr: rate('krYds', 'kr'), pr: rate('prYds', 'pr') }
}
export function specialValue(l: StatLine, r: SpecialRates): Record<'K' | 'P' | 'RET', number> {
  const S = AWARDS.special
  return {
    K: (v(l, 'fgm') - v(l, 'fga') * r.fg) * S.perFieldGoal + v(l, 'fga') * S.perTry,
    P: (v(l, 'puntNet') - v(l, 'punts') * r.net) * S.perPuntYard,
    RET: (v(l, 'krYds') - v(l, 'kr') * r.kr + v(l, 'prYds') - v(l, 'pr') * r.pr) * S.perReturnYard + (v(l, 'krTd') + v(l, 'prTd')) * S.returnTd,
  }
}

// ---- Why he won ----

const n = (x: number) => Math.round(x).toLocaleString('en-US')
const plural = (x: number, one: string, many = `${one}s`) => `${n(x)} ${Math.round(x) === 1 ? one : many}`
const WORDS = ['', '', 'Second', 'Third', 'Fourth', 'Fifth']
const ordinal = (x: number) => {
  const t = x % 100
  return `${x}${t > 10 && t < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][x % 10] ?? 'th')}`
}
/** "the Bears'", "the Heat's". */
const possessive = (name: string) => `the ${name}${name.endsWith('s') ? "'" : "'s"}`

/** The numbers a position is known by, and how to say each. */
const STATS: { key: StatKey; say: (l: StatLine) => string; for: Position[] }[] = [
  { key: 'passYds', for: ['QB', 'RB'], say: (l) => `${plural(v(l, 'passYds'), 'passing yard')}${v(l, 'passTd') ? ` and ${plural(v(l, 'passTd'), 'touchdown')}` : ''}` },
  { key: 'passTd', for: ['QB', 'RB'], say: (l) => plural(v(l, 'passTd'), 'touchdown pass', 'touchdown passes') },
  { key: 'rushYds', for: ['RB', 'QB'], say: (l) => `${plural(v(l, 'rushYds'), 'rushing yard')}${v(l, 'rushTd') ? ` and ${plural(v(l, 'rushTd'), 'touchdown')}` : ''}` },
  { key: 'rushTd', for: ['RB', 'QB'], say: (l) => plural(v(l, 'rushTd'), 'rushing touchdown') },
  { key: 'recYds', for: ['WR', 'TE', 'RB'], say: (l) => `${plural(v(l, 'recYds'), 'receiving yard')}${v(l, 'recTd') ? ` and ${plural(v(l, 'recTd'), 'touchdown')}` : ''}` },
  { key: 'rec', for: ['WR', 'TE'], say: (l) => plural(v(l, 'rec'), 'catch', 'catches') },
  { key: 'recTd', for: ['WR', 'TE'], say: (l) => plural(v(l, 'recTd'), 'touchdown catch', 'touchdown catches') },
  { key: 'sacks', for: ['DL', 'EDGE', 'LB'], say: (l) => `${plural(v(l, 'sacks'), 'sack')} and ${plural(v(l, 'tackles'), 'tackle')}` },
  { key: 'int', for: ['DB', 'LB'], say: (l) => `${plural(v(l, 'int'), 'interception')}${v(l, 'passesDefended') ? ` and ${plural(v(l, 'passesDefended'), 'pass broken up', 'passes broken up')}` : ''}` },
  { key: 'passesDefended', for: ['DB', 'LB'], say: (l) => plural(v(l, 'passesDefended'), 'pass broken up', 'passes broken up') },
  { key: 'tackles', for: ['LB', 'DB', 'DL', 'EDGE'], say: (l) => plural(v(l, 'tackles'), 'tackle') },
]

interface League {
  s: GameState
  lines: Map<string, { line: StatLine; teamId: string; position: Position | null }>
  twoWay: boolean
}
const rankOf = (x: League, k: StatKey, mine: number) => 1 + [...x.lines.values()].filter((o) => v(o.line, k) > mine).length

/** Teams best first by a season figure. */
function teamRank(s: GameState, teamId: string, of: (id: string) => number): number {
  const mine = of(teamId)
  return 1 + s.franchises.filter((f) => of(f.id) > mine).length
}
function sacksAgainst(s: GameState): Map<string, number> {
  const out = new Map<string, number>()
  for (const g of s.season!.games) {
    const box = s.season!.box[g.id]
    if (g.phase !== 'RegularSeason' || !box) continue
    out.set(g.homeId, (out.get(g.homeId) ?? 0) + box.teams[0].sacksTaken)
    out.set(g.awayId, (out.get(g.awayId) ?? 0) + box.teams[1].sacksTaken)
  }
  return out
}

/** Reasons for a blocker, best first: he has no numbers of his own, so it's what his line did. */
function blockerReasons(x: League, e: Entry): string[] {
  const { s } = x
  const nick = teamNickname(s.franchises.find((f) => f.id === e.teamId)!)
  const linemates = [...x.lines.entries()].filter(([, o]) => o.teamId === e.teamId && o.position === 'OL')
  const best = linemates.every(([id, o]) => id === e.p.id || blockingScore(o.line) <= blockingScore(e.line))
  const rush = teamRank(s, e.teamId, (id) => s.season!.standings[id]?.rushYds ?? 0)
  const sacks = sacksAgainst(s)
  const fewest = teamRank(s, e.teamId, (id) => -(sacks.get(id) ?? 0))
  const passes = [...x.lines.values()].some((o) => v(o.line, 'passAtt') > 0)
  const out: string[] = []
  const who = best ? 'Was the top blocker for' : 'Cleared the way for'
  if (rush === 1) out.push(`${who} ${possessive(nick)} league-leading running game.`)
  if (passes && fewest === 1) out.push(`${best ? 'Led' : 'Helped'} the ${nick} ${best ? 'to' : 'give up'} the fewest sacks${best ? ' allowed' : ''} in the league, ${n(sacks.get(e.teamId) ?? 0)}.`)
  if (rush > 1 && rush <= 5) out.push(`${who} ${possessive(nick)} running game, ${ordinal(rush)} best in the league.`)
  if (passes && fewest > 1 && fewest <= 5) out.push(`Anchored a ${nick} line that gave up the ${ordinal(fewest)}-fewest sacks in the league.`)
  const allowed = v(e.line, 'sacksAllowed')
  if (passes && allowed <= 4) out.push(allowed === 0 ? `Didn't give up a sack all season for the ${nick}.` : `Gave up only ${plural(allowed, 'sack')} all season for the ${nick}.`)
  out.push(best ? `Was the best blocker on ${possessive(nick)} line all season.` : `Won far more than his share of blocks for the ${nick}.`)
  return out
}

function kickReasons(x: League, l: StatLine, slot: 'K' | 'P' | 'RET'): string[] {
  if (slot === 'K') {
    const pct = v(l, 'fga') ? Math.round((100 * v(l, 'fgm')) / v(l, 'fga')) : 0
    return [`${rankOf(x, 'fgm', v(l, 'fgm')) === 1 ? 'Led the league with' : 'Made'} ${plural(v(l, 'fgm'), 'field goal')} in ${plural(v(l, 'fga'), 'try', 'tries')} (${pct}%), the longest from ${n(v(l, 'fgLong'))} yards.`]
  }
  if (slot === 'P') return [`Averaged ${(v(l, 'puntGross') / Math.max(1, v(l, 'punts'))).toFixed(1)} yards a punt and ${(v(l, 'puntNet') / Math.max(1, v(l, 'punts'))).toFixed(1)} after returns, with ${n(v(l, 'puntsInside20'))} inside the 20.`]
  const td = v(l, 'krTd') + v(l, 'prTd')
  return [`Returned kicks and punts for ${plural(v(l, 'krYds') + v(l, 'prYds'), 'yard')}${td ? ` and ${plural(td, 'touchdown')}` : ''}.`]
}

/** Why, in a line: what he led the league in, or placed in, or else his numbers. Not a reason already used. */
function reason(x: League, e: Entry, used: Set<string>): string {
  const all: string[] = []
  if (e.p.position === 'OL') all.push(...blockerReasons(x, e))
  const ranked = STATS.filter((t) => (t.for.includes(e.p.position) || x.twoWay) && v(e.line, t.key) > 0)
    .map((t, i) => ({ t, rank: rankOf(x, t.key, v(e.line, t.key)), i }))
    .sort((a, b) => a.rank - b.rank || a.i - b.i)
  // Fifth of 32 teams' men is worth saying; fifth of six teams' isn't.
  const worthSaying = Math.min(5, Math.ceil(x.s.franchises.length / 4))
  for (const { t, rank } of ranked) {
    if (rank === 1) all.push(`Led the league with ${t.say(e.line)}.`)
    else if (rank <= worthSaying) all.push(`${WORDS[rank]} in the league with ${t.say(e.line)}.`)
  }
  const plain = overallText(e.line)
  if (plain) all.push(`${plain.charAt(0).toUpperCase()}${plain.slice(1)}.`)
  const text = all.find((a) => !used.has(a)) ?? all[0] ?? 'Stood out all season.'
  used.add(text)
  return text
}

// ---- Coaches ----

/** How far each y is from what a straight line through all of them says for its x. */
function beyondExpected(xs: number[], ys: number[]): number[] {
  const mx = average(xs)
  const my = average(ys)
  const sxx = xs.reduce((t, x) => t + (x - mx) ** 2, 0)
  // Better talent is never expected to do worse.
  const slope = sxx ? Math.max(0, xs.reduce((t, x, i) => t + (x - mx) * (ys[i]! - my), 0) / sxx) : 0
  return ys.map((y, i) => y - (my + slope * (xs[i]! - mx)))
}

interface TeamYear { id: string; win: number; talent: number; offense: number; defense: number; offTalent: number; defTalent: number; last: { wins: number; losses: number; ties: number } | null }

/** Results and the talent that produced them, weighted by who was on the field, so a team that lost its stars is judged as the team it was. */
function teamYears(x: League): TeamYear[] {
  const { s } = x
  const byId = new Map(s.players.map((p) => [p.id, p]))
  const sums = new Map(s.franchises.map((f) => [f.id, { off: 0, offSnaps: 0, def: 0, defSnaps: 0 }]))
  for (const [id, o] of x.lines) {
    const p = byId.get(id)
    const t = sums.get(o.teamId)
    if (!p || !t) continue
    const c = capabilities(p)
    t.off += v(o.line, 'snapsOff') * (c.offenseRun + c.offensePass)
    t.offSnaps += v(o.line, 'snapsOff')
    t.def += v(o.line, 'snapsDef') * (c.defenseRun + c.defensePass)
    t.defSnaps += v(o.line, 'snapsDef')
  }
  return s.franchises.flatMap((f) => {
    const r = s.season!.standings[f.id]
    const t = sums.get(f.id)!
    if (!r?.games || !t.offSnaps || !t.defSnaps) return []
    const last = f.seasons.at(-1)
    return [{
      id: f.id,
      win: (r.wins + r.ties / 2) / r.games,
      offTalent: t.off / t.offSnaps / 2,
      defTalent: t.def / t.defSnaps / 2,
      talent: (t.off / t.offSnaps + t.def / t.defSnaps) / 4,
      // Points, with yards counted as the points they usually bring.
      offense: (r.pointsFor + (r.rushYds + r.passYds) / 15) / r.games,
      defense: -(r.pointsAgainst + (r.rushYdsAllowed + r.passYdsAllowed) / 15) / r.games,
      last: last && last.year === s.season!.year - 1 ? { wins: last.wins, losses: last.losses, ties: last.ties } : null,
    }]
  })
}

const record = (r: { wins: number; losses: number; ties: number }) => `${r.wins}-${r.losses}${r.ties ? `-${r.ties}` : ''}`
/** "a 9-3", "an 11-1". */
const article = (text: string) => `${/^(8|11|18)(\D|$)/.test(text) ? 'an' : 'a'} ${text}`
const rankIn = (xs: number[], mine: number) => 1 + xs.filter((x) => x > mine).length

/** The best player at a job who missed a good part of the season: someone the coach did without. */
function missed(x: League, teamId: string, positions: Position[]): { name: string; time: string } | null {
  const { s } = x
  const games = s.season!.standings[teamId]!.games
  const ability = (p: Player) => {
    const c = capabilities(p)
    return OFFENSE.includes(p.position) ? c.offenseRun + c.offensePass : c.defenseRun + c.defensePass
  }
  for (const position of positions) {
    const best = s.players.filter((p) => p.teamId === teamId && p.position === position).sort((a, b) => ability(b) - ability(a))[0]
    if (!best) continue
    const out = games - v(x.lines.get(best.id)?.line, 'gp')
    const hurt = best.unavailability.some((u) => u.type === 'INJURY' && u.startDate.slice(0, 4) >= String(s.season!.year))
    if (hurt && out >= games * 0.3) return { name: `${best.firstName} ${best.lastName}`, time: out >= games ? 'the whole season' : plural(out, 'game') }
  }
  return null
}

function coaches(x: League): Partial<Record<AwardId, AwardWinner>> {
  const { s } = x
  const C = AWARDS.coach
  const teams = teamYears(x)
  if (teams.length < 2) return {}
  const out: Partial<Record<AwardId, AwardWinner>> = {}
  const pick = (role: Coach['role'], scores: number[], ok: (t: TeamYear) => boolean, say: (t: TeamYear) => string): AwardWinner | undefined => {
    let best: { c: Coach; t: TeamYear; score: number } | null = null
    teams.forEach((t, i) => {
      const c = s.coaches.find((k) => k.teamId === t.id && k.role === role && !k.interimFrom)
      if (c && ok(t) && scores[i]! > (best?.score ?? -Infinity)) best = { c, t, score: scores[i]! }
    })
    if (!best) return undefined
    const { c, t } = best as { c: Coach; t: TeamYear }
    return { id: c.id, name: `${c.firstName} ${c.lastName}`, teamId: t.id, text: say(t) }
  }
  const nick = (id: string) => teamNickname(s.franchises.find((f) => f.id === id)!)

  const beyond = beyondExpected(teams.map((t) => t.talent), teams.map((t) => t.win))
  const lastPct = (t: TeamYear) => (t.last ? (t.last.wins + t.last.ties / 2) / Math.max(1, t.last.wins + t.last.losses + t.last.ties) : t.win)
  const hc = pick('HC', teams.map((t, i) => beyond[i]! + C.results * t.win + C.improvement * (t.win - lastPct(t))), (t) => t.win >= C.minWinPct, (t) => {
    const r = s.season!.standings[t.id]!
    const rank = rankIn(teams.map((o) => o.talent), t.talent)
    const hurt = missed(x, t.id, x.twoWay ? ['QB', 'RB'] : ['QB'])
    if (t.last && t.win - lastPct(t) >= 0.25) return `Turned ${article(record(t.last))} team into ${article(record(r))} one.`
    if (hurt) return `Went ${record(r)} despite losing ${hurt.name} for ${hurt.time}.`
    if (rank > teams.length / 3) return `Went ${record(r)} with only the ${ordinal(rank)} most talented team in the league.`
    return `Got more out of the ${nick(t.id)} than anyone expected, going ${record(r)}.`
  })
  if (hc) out.hc = hc

  const unit = (role: 'OC' | 'DC') => {
    const talent = teams.map((t) => (role === 'OC' ? t.offTalent : t.defTalent))
    const results = teams.map((t) => (role === 'OC' ? t.offense : t.defense))
    const mean = average(results)
    const scale = spread(results)
    const over = beyondExpected(talent, results)
    const winner = pick(role, over.map((o, i) => o / scale + (C.unitResults * (results[i]! - mean)) / scale), (t) => (role === 'OC' ? t.offense : t.defense) >= mean, (t) => {
      const place = rankIn(results, role === 'OC' ? t.offense : t.defense)
      const rank = rankIn(talent, role === 'OC' ? t.offTalent : t.defTalent)
      const word = role === 'OC' ? 'offense' : 'defense'
      const best = place === 1 ? `the league's best ${word}` : `the league's ${ordinal(place)}-best ${word}`
      const hurt = missed(x, t.id, role === 'OC' ? ['QB', 'RB', 'WR'] : ['EDGE', 'DL', 'LB', 'DB'])
      if (hurt) return `Built ${best} despite losing ${hurt.name} for ${hurt.time}.`
      return rank > place + teams.length / 5 ? `Built ${best} with only its ${ordinal(rank)} most talented group of players.` : `Built ${best}, and got more from it than its talent promised.`
    })
    if (winner) out[role === 'OC' ? 'oc' : 'dc'] = winner
  }
  unit('OC')
  unit('DC')
  return out
}

// ---- Choosing ----

/** Season awards for the season just played; null without one. Pure: changes nothing. */
export function chooseAwards(s: GameState): SeasonAwards | null {
  const season = s.season
  if (!season || season.year !== s.clock.leagueYear || !season.games.some((g) => g.phase === 'RegularSeason' && g.played)) return null
  const twoWay = isOnePlatoon(s)
  const year = season.year
  const positions = new Map<string, Position>([...s.players, ...s.retired].flatMap((p) => (p.position ? [[p.id, p.position]] : [])))
  const x: League = {
    s, twoWay,
    lines: new Map(Object.entries(season.players).filter(([, l]) => Object.keys(l.regular).length).map(([id, l]) => [id, { line: l.regular, teamId: l.teamId, position: positions.get(id) ?? null }])),
  }
  const active = new Set(s.franchises.map((f) => f.id))
  const typical = typicalSeason([...x.lines.values()].flatMap((o) => (o.position ? [{ position: o.position, line: o.line }] : [])), s.franchises.length, twoWay)
  const entries: Entry[] = s.players.flatMap((p) => {
    const o = x.lines.get(p.id)
    return o && active.has(o.teamId) ? [{ p, teamId: o.teamId, line: o.line, index: positionScore(p.position, o.line, twoWay) / (typical.get(p.position) ?? 1) }] : []
  })
  const enough = (e: Entry) => v(e.line, 'gp') >= AWARDS.minGames * (season.standings[e.teamId]?.games ?? 1)
  const regulars = entries.filter(enough)
  const pct = (id: string) => {
    const r = season.standings[id]
    return r?.games ? (r.wins + r.ties / 2) / r.games : 0
  }
  const best = (list: Entry[], score: (e: Entry) => number, atLeast = 0): Entry | null => {
    let top: Entry | null = null
    let most = atLeast
    for (const e of list) {
      const n2 = score(e)
      if (n2 > most) [top, most] = [e, n2]
    }
    return top
  }
  const winners: SeasonAwards['winners'] = {}
  const give = (id: AwardId, e: Entry | null, text?: string) => {
    if (e) winners[id] = { id: e.p.id, name: `${e.p.firstName} ${e.p.lastName}`, teamId: e.teamId, position: e.p.position, text: text ?? reason(x, e, new Set()) }
    return e
  }

  // MVP: everything he did, on a team that won. Positions that carry more of a game do more, so in
  // modern football it is nearly always a quarterback.
  const T = AWARDS.mvpTeam
  const mvp = give('mvp', best(regulars.filter((e) => twoWay || SKILL.includes(e.p.position)), (e) => (twoWay ? overallScore(e.line) : offenseScore(e.line)) * (T.base + T.perWinPct * pct(e.teamId))))
  const notMvp = (e: Entry) => (e.p.id === mvp?.p.id ? AWARDS.opoyMvp : 1)
  if (twoWay) give('poy', best(regulars.filter((e) => e.p.position !== 'OL'), (e) => e.index * notMvp(e)))
  else {
    give('opoy', best(regulars.filter((e) => SKILL.includes(e.p.position)), (e) => e.index * notMvp(e) * (e.p.position === 'QB' ? AWARDS.opoyQb : 1)))
    give('dpoy', best(regulars.filter((e) => DEFENSE.includes(e.p.position)), (e) => defenseScore(e.line) / (typical.get(e.p.position) ?? 1) ** AWARDS.dpoyPosition))
  }

  // Rookies: his first season with a stat line, in the class that came in with the year (or waited for his chance).
  const R = AWARDS.rookie
  const rookies = regulars.filter((e) => (e.p.entryYear ?? -Infinity) >= year - 1 && !s.stats.players[e.p.id]?.some((r) => r.year < year && v(r.regular, 'gp') > 0))
  const rookieScore = (e: Entry) => e.index * (e.p.position === 'QB' ? R.qb : e.p.position === 'OL' ? R.line : 1)
  if (twoWay) give('roy', best(rookies, rookieScore, R.minimum))
  else {
    give('oroy', best(rookies.filter((e) => OFFENSE.includes(e.p.position)), rookieScore, R.minimum))
    give('droy', best(rookies.filter((e) => DEFENSE.includes(e.p.position)), rookieScore, R.minimum))
  }

  comeback(x, entries, regulars, positions, give)

  // Special teams, and the All-Pro teams.
  const rates = specialRates([...x.lines.values()].map((o) => o.line))
  const kicking = (slot: 'K' | 'P' | 'RET') => {
    const chances = (l: StatLine) => (slot === 'K' ? v(l, 'fga') : slot === 'P' ? v(l, 'punts') : v(l, 'kr') + v(l, 'pr'))
    const most = Math.max(0, ...entries.map((e) => chances(e.line)))
    return entries.filter((e) => most > 0 && chances(e.line) >= most * 0.3).map((e) => ({ e, score: specialValue(e.line, rates)[slot] })).sort((a, b) => b.score - a.score)
  }
  const first: AllProPick[] = []
  const second: AllProPick[] = []
  const used = new Set<string>()
  const toPick = (slot: AllProSlot, e: Entry, text: string): AllProPick => ({ slot, id: e.p.id, name: `${e.p.firstName} ${e.p.lastName}`, teamId: e.teamId, position: e.p.position, text })
  const starters = twoWay ? STARTERS : STARTERS_TWO_PLATOON
  const allPro = (e: Entry) => e.index * (e.p.id === mvp?.p.id ? AWARDS.mvpAllPro : 1)
  for (const position of twoWay ? OFFENSE.filter((p) => regulars.some((e) => e.p.position === p)) : [...OFFENSE, ...DEFENSE]) {
    // A two-way eleven has no receivers of its own until the league does.
    const ranked = regulars.filter((e) => e.p.position === position).sort((a, b) => allPro(b) - allPro(a))
    ranked.slice(0, 2 * starters[position]).forEach((e, i) => (i < starters[position] ? first : second).push(toPick(position, e, reason(x, e, used))))
  }
  if (!twoWay) {
    let special: { e: Entry; score: number; slot: 'K' | 'P' | 'RET' } | null = null
    for (const slot of ['K', 'P', 'RET'] as const) {
      const ranked = kicking(slot)
      if (ranked[0] && ranked[0].score > (special?.score ?? 0)) special = { ...ranked[0], slot }
      ranked.slice(0, 2).forEach(({ e }, i) => (i ? second : first).push(toPick(slot, e, kickReasons(x, e.line, slot)[0]!)))
    }
    if (special) give('stpoy', special.e, kickReasons(x, special.e.line, special.slot)[0])
  }

  Object.assign(winners, coaches(x))
  manOfTheYear(s, entries, give)
  return { year, ...(twoWay ? { twoWay: true } : {}), winners, first, second }
}

type Give = (id: AwardId, e: Entry | null, text?: string) => Entry | null

/**
 * Comeback Player (Jeff): the biggest rise from last year's value, for a man who was good before
 * that, so a young player's breakout isn't a comeback. Both years are measured against a typical
 * starter at his position, from the stat lines kept for every season.
 */
function comeback(x: League, entries: Entry[], regulars: Entry[], positions: Map<string, Position>, give: Give) {
  const { s, twoWay } = x
  const C = AWARDS.comeback
  const year = s.season!.year
  const typicalIn = new Map<number, Map<Position, number>>()
  const indexIn = (e: Entry, y: number): number => {
    let t = typicalIn.get(y)
    if (!t) {
      const lines = Object.entries(s.stats.players).flatMap(([id, rows]) => {
        const r = rows.find((q) => q.year === y)
        const position = positions.get(id)
        return r && position ? [{ position, line: r.regular }] : []
      })
      typicalIn.set(y, (t = typicalSeason(lines, s.franchises.length, twoWay)))
    }
    const l = s.stats.players[e.p.id]?.find((r) => r.year === y)?.regular
    return l ? positionScore(e.p.position, l, twoWay) / (t.get(e.p.position) ?? 1) : 0
  }
  // Nothing to come back from in a league's first recorded year.
  const years = s.stats.league.map((l) => l.year).filter((y) => y < year)
  if (!years.includes(year - 1) || !entries.length) return
  const onlyLastYear = years.length === 1
  let best: { e: Entry; rise: number; last: number } | null = null
  for (const e of regulars) {
    if (e.index < C.goodYear || (e.p.entryYear ?? -Infinity) >= year - 1) continue
    const last = Math.max(0, indexIn(e, year - 1))
    const rise = e.index - last
    if (last > C.lowYear || rise <= (best?.rise ?? 0)) continue
    const before = s.stats.players[e.p.id]?.some((r) => r.year < year - 1 && indexIn(e, r.year) >= C.goodYear)
    // With no records that far back, a veteran is taken to have been a regular.
    if (before || (onlyLastYear && e.p.seasons >= C.veteranSeasons)) best = { e, rise, last }
  }
  if (!best) return
  const { e } = best
  const lastLine = s.stats.players[e.p.id]?.find((r) => r.year === year - 1)?.regular
  const played = v(lastLine, 'gp')
  const games = Object.values(s.stats.players).reduce((t, rows) => Math.max(t, v(rows.find((r) => r.year === year - 1)?.regular, 'gp')), 0)
  const why = reason(x, e, new Set())
  const then = !played ? `Didn't play in ${year - 1}.` : played <= games * 0.6 ? `Played only ${plural(played, 'game')} in ${year - 1}.` : `Struggled in ${year - 1}.`
  give('comeback', e, `${then} This year: ${why.charAt(0).toLowerCase()}${why.slice(1)}`)
}

/** Man of the Year (Jeff): the year's good news about him, less the bad, and his character. No one wins it twice. */
function manOfTheYear(s: GameState, entries: Entry[], give: Give) {
  const past = new Set((s.awards ?? []).flatMap((a) => a.winners.man?.id ?? []))
  const deeds = s.events.deeds ?? {}
  let best: { e: Entry; score: number } | null = null
  for (const e of entries) {
    if (past.has(e.p.id) || !e.p.teamId) continue
    const score = (deeds[e.p.id]?.points ?? 0) + AWARDS.man.character * (e.p.character - 50)
    if (score > (best?.score ?? 0)) best = { e, score }
  }
  if (!best) return
  const headline = deeds[best.e.p.id]?.headline
  give('man', best.e, headline ? `In the news this year: "${headline}${/[.!?]$/.test(headline) ? '' : '.'}"` : 'Respected all year in the locker room and around town.')
}

// ---- Giving them out ----

/** Year end: the awards chosen, fame gained, and the news told. Once a year. */
export function giveAwards(s: GameState): GameState {
  if (s.awards?.some((a) => a.year === s.clock.leagueYear)) return s
  const a = chooseAwards(s)
  if (!a) return s
  const F = AWARD_FAME
  const honors = new Map<string, number[]>()
  const add = (id: string, x: number | undefined) => x && honors.set(id, [...(honors.get(id) ?? []), x])
  for (const [id, w] of Object.entries(a.winners) as [AwardId, AwardWinner][]) add(w.id, F.awards[id])
  for (const p of a.first) add(p.id, F.first)
  for (const p of a.second) add(p.id, F.second)
  const players = s.players.map((p) => {
    const xs = honors.get(p.id)
    if (!xs) return p
    const most = Math.max(...xs)
    return { ...p, fame: fameGain(p.fame, most + F.others * (xs.reduce((t, x) => t + x, 0) - most)) }
  })
  // Why each won is kept for the latest season; before that, just the names.
  const older = (s.awards ?? []).map(({ winners, first, second, ...rest }) => {
    const bare = <T extends AwardWinner>(w: T): T => ({ ...w, text: undefined }) // undefined isn't saved
    return { ...rest, winners: Object.fromEntries(Object.entries(winners).map(([k, w]) => [k, bare(w)])), first: first.map(bare), second: second.map(bare) }
  })
  const { deeds: _, ...events } = s.events
  let next: GameState = { ...s, players, awards: [...older, a], events }
  const team = (id: string) => s.franchises.find((f) => f.id === id)!
  const mvp = a.winners.mvp
  if (mvp) next = fireEvent(next, 'SEASON_MVP', { teamId: mvp.teamId, personName: mvp.name, teamName: teamFullName(team(mvp.teamId)), leagueName: s.league.name, year: a.year, did: mvp.text!.replace(/\.$/, '') })
  const me = s.userFranchiseId
  const mine = AWARD_ORDER.flatMap((id) => (a.winners[id]?.teamId === me ? [`${a.winners[id]!.name} is the ${AWARD_TITLES[id]}.`] : []))
  const allPro = (list: AllProPick[], label: string) => {
    const names = [...new Set(list.filter((p) => p.teamId === me).map((p) => p.name))]
    return names.length ? [`${label}: ${names.join(', ')}.`] : []
  }
  const did = [...mine, ...allPro(a.first, 'First-Team All-Pro'), ...allPro(a.second, 'Second-Team All-Pro')].join(' ')
  if (did) next = fireEvent(next, 'SEASON_HONORS', { teamId: me, nickname: teamNickname(team(me)), did })
  return next
}

/** What a man has won, most important first: "Most Valuable Player 2028". For his card. */
export function honorsOf(s: GameState, id: string): { title: string; years: number[] }[] {
  const out: { title: string; years: number[] }[] = []
  const collect = (title: string, won: (a: SeasonAwards) => boolean) => {
    const years = (s.awards ?? []).filter(won).map((a) => a.year)
    if (years.length) out.push({ title, years })
  }
  for (const k of AWARD_ORDER) collect(AWARD_TITLES[k], (a) => a.winners[k]?.id === id)
  collect('First-Team All-Pro', (a) => a.first.some((p) => p.id === id))
  collect('Second-Team All-Pro', (a) => a.second.some((p) => p.id === id) && !a.first.some((p) => p.id === id))
  return out
}
