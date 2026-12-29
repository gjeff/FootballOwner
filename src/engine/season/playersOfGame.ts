import { GAME_SCORE, OVERALL_DEFENSE, PLAY_WEEKS, PLAYER_OF_GAME_FAME } from '@/data/playersOfGame'
import type { GameState } from '@/types/game'
import type { GameBest } from '@/types/season'
import type { PlayerLook, Position } from '@/types/people'
import { weeksIn } from '../calendar/plan'
import { positionLabel } from '../league/positions'
import { regularSeasonGames } from '../rules/competition'
import type { GameResult, HighlightTag, StatKey, StatLine } from '../sim/types'

// Team players of the game (Jeff, Dec 28): each team's best on offense, on defense and overall,
// every game. Chosen once from the stat lines when the week is applied; only the names are kept,
// and what they did is read back from the box score.

const v = (l: StatLine, k: StatKey) => l[k] ?? 0
const sum = (l: StatLine, w: Partial<Record<StatKey, number>>) => (Object.entries(w) as [StatKey, number][]).reduce((t, [k, x]) => t + v(l, k) * x, 0)

export const offenseScore = (l: StatLine) => sum(l, GAME_SCORE.offense)
export const defenseScore = (l: StatLine) => sum(l, GAME_SCORE.defense)
export function specialScore(l: StatLine) {
  const w = GAME_SCORE.special
  return v(l, 'fgm') * w.fgm + (v(l, 'fga') - v(l, 'fgm')) * w.fgMissed + (v(l, 'krYds') + v(l, 'prYds')) * w.returnYds + v(l, 'krTd') * w.krTd + v(l, 'prTd') * w.prTd + v(l, 'kicksBlocked') * w.kicksBlocked
}

/** Everything he did, both sides of the ball and the kicking game. */
export const overallScore = (l: StatLine) => offenseScore(l) + OVERALL_DEFENSE * defenseScore(l) + specialScore(l)

function top(ids: string[], score: (id: string) => number): string | null {
  let best: string | null = null
  let most = 0
  for (const id of ids) {
    const x = score(id)
    if (x > most) [best, most] = [id, x]
  }
  return best
}

/** Each team's players of the game, home then away. Null when no one did anything to name. */
export function pickPlayersOfGame(r: GameResult): [GameBest | null, GameBest | null] {
  // A game that ended a man's career, or his life, isn't one to give him an award for.
  const out = new Set(r.injuries.filter((i) => i.catastrophic).map((i) => i.playerId))
  const side = (teamId: string): GameBest | null => {
    const ids = r.condition.filter((c) => c.teamId === teamId && !out.has(c.playerId) && r.playerStats[c.playerId]).map((c) => c.playerId)
    const line = (id: string) => r.playerStats[id]!
    const offense = top(ids, (id) => offenseScore(line(id)))
    const defense = top(ids, (id) => defenseScore(line(id)))
    const overall = top(ids, (id) => overallScore(line(id)))
    return overall && offense && defense ? { overall, offense, defense } : null
  }
  return [side(r.homeId), side(r.awayId)]
}

/** Fame gained by each player named in a game. */
export function fameGained(best: GameBest, lost: boolean, fameOf: (id: string) => number): Map<string, number> {
  const F = PLAYER_OF_GAME_FAME
  const out = new Map<string, number>()
  const add = (id: string, amount: number) => out.set(id, Math.max(out.get(id) ?? 0, amount * (lost ? F.losingShare : 1) * Math.max(0, 1 - fameOf(id) / F.ceiling)))
  add(best.overall, F.overall)
  add(best.offense, F.unit)
  add(best.defense, F.unit)
  return out
}

// ---- What they did, in words ----

const count = (n: number, one: string, many = `${one}s`) => `${(Math.round(n * 10) / 10).toLocaleString('en-US')} ${n === 1 ? one : many}`

/** "18 of 27 for 243 yards, 2 TD", then his next best line, if he had one. */
export function offenseText(l: StatLine): string {
  const parts: { w: number; text: string }[] = []
  const W = GAME_SCORE.offense
  const td = (k: StatKey) => (v(l, k) ? `, ${v(l, k)} TD` : '')
  if (v(l, 'passAtt')) parts.push({ w: v(l, 'passYds') * W.passYds + v(l, 'passTd') * W.passTd, text: `${v(l, 'passComp')} of ${v(l, 'passAtt')} for ${count(v(l, 'passYds'), 'yard')}${td('passTd')}${v(l, 'passInt') ? `, ${v(l, 'passInt')} INT` : ''}` })
  if (v(l, 'rushAtt')) parts.push({ w: v(l, 'rushYds') * W.rushYds + v(l, 'rushTd') * W.rushTd, text: `${count(v(l, 'rushAtt'), 'carry', 'carries')}, ${count(v(l, 'rushYds'), 'yard')}${td('rushTd')}` })
  if (v(l, 'rec')) parts.push({ w: v(l, 'recYds') * W.recYds + v(l, 'recTd') * W.recTd, text: `${count(v(l, 'rec'), 'catch', 'catches')}, ${count(v(l, 'recYds'), 'yard')}${td('recTd')}` })
  parts.sort((a, b) => b.w - a.w)
  return parts.filter((p, i) => i === 0 || (i === 1 && p.w >= 2)).map((p) => p.text).join('; ')
}

export function defenseText(l: StatLine): string {
  const all: [number, string][] = [
    [v(l, 'intTd') + v(l, 'fumbleRecTd'), count(v(l, 'intTd') + v(l, 'fumbleRecTd'), 'touchdown')],
    [v(l, 'int'), count(v(l, 'int'), 'interception')],
    [v(l, 'sacks'), count(v(l, 'sacks'), 'sack')],
    [v(l, 'fumbleRec'), count(v(l, 'fumbleRec'), 'fumble recovery', 'fumble recoveries')],
    [v(l, 'forcedFumbles'), count(v(l, 'forcedFumbles'), 'forced fumble')],
    [v(l, 'safeties'), count(v(l, 'safeties'), 'safety', 'safeties')],
    [v(l, 'tackles'), count(v(l, 'tackles'), 'tackle')],
    [v(l, 'passesDefended'), `${count(v(l, 'passesDefended'), 'pass', 'passes')} defended`],
  ]
  return all.filter(([n]) => n > 0).slice(0, 3).map(([, t]) => t).join(', ')
}

function specialText(l: StatLine): string {
  const td = v(l, 'krTd') + v(l, 'prTd')
  return [
    v(l, 'fga') ? `${v(l, 'fgm')} of ${v(l, 'fga')} field goals` : '',
    td ? count(td, 'return touchdown') : v(l, 'krYds') + v(l, 'prYds') >= 40 ? count(v(l, 'krYds') + v(l, 'prYds'), 'return yard') : '',
    v(l, 'kicksBlocked') ? count(v(l, 'kicksBlocked'), 'blocked kick') : '',
  ].filter(Boolean).join(', ')
}

/** Everything worth saying about the overall choice, the side of the ball that won it first. */
export function overallText(l: StatLine): string {
  const parts = [
    { w: offenseScore(l), text: offenseText(l) },
    { w: OVERALL_DEFENSE * defenseScore(l), text: defenseText(l) },
    { w: specialScore(l), text: specialText(l) },
  ].filter((p) => p.text).sort((a, b) => b.w - a.w)
  return parts.filter((p, i) => i === 0 || (i === 1 && p.w >= 5)).map((p) => p.text).join('; ')
}

// ---- For the screens ----

export interface NamedPlayer {
  id: string
  name: string
  position: string
  text: string
  look?: PlayerLook
  /** Times he has been his team's player of the game this season, postseason included. */
  times: number
}
export interface PlayersOfGame {
  teamId: string
  overall: NamedPlayer
  offense: NamedPlayer
  defense: NamedPlayer
}

function named(s: GameState, id: string, text: string): NamedPlayer | null {
  const p: { firstName: string; lastName: string; position?: Position; look?: PlayerLook } | undefined = s.players.find((x) => x.id === id) ?? s.retired.find((x) => x.id === id)
  if (!p) return null
  const line = s.season?.players[id]
  return { id, name: `${p.firstName} ${p.lastName}`, position: p.position ? positionLabel(s, p.position) : '', text, times: (line?.regular.pog ?? 0) + (line?.post.pog ?? 0), ...(p.look ? { look: p.look } : {}) }
}

/** A team's players of the game with what they did; null for a game from before they were named. */
export function playersOfGame(s: GameState, gameId: string, teamId = s.userFranchiseId): PlayersOfGame | null {
  const g = s.season?.games.find((x) => x.id === gameId)
  const box = s.season?.box[gameId]
  const best = g && box?.best?.[teamId === g.homeId ? 0 : 1]
  if (!g || !best || (teamId !== g.homeId && teamId !== g.awayId)) return null
  const line = (id: string) => box.players[id] ?? {}
  const overall = named(s, best.overall, overallText(line(best.overall)))
  const offense = named(s, best.offense, offenseText(line(best.offense)))
  const defense = named(s, best.defense, defenseText(line(best.defense)))
  return overall && offense && defense ? { teamId, overall, offense, defense } : null
}

/** A team's biggest games on offense, best first. */
export function topOffense(s: GameState, r: GameResult, teamId: string, limit: number): NamedPlayer[] {
  return r.condition
    .filter((c) => c.teamId === teamId && r.playerStats[c.playerId])
    .map((c) => ({ id: c.playerId, line: r.playerStats[c.playerId]!, score: offenseScore(r.playerStats[c.playerId]!) }))
    .filter((x) => v(x.line, 'passAtt') + v(x.line, 'rushAtt') + v(x.line, 'rec') > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .flatMap((x) => named(s, x.id, offenseText(x.line)) ?? [])
}

const ICON_SIZE: Partial<Record<HighlightTag['icon'], number>> = { touchdown: 4, turnover: 3, bigPlay: 2.5, safety: 3, fieldGoal: 1.5, stop: 1.5, leadChange: 3 }

/** One highlight to remember a game by: his team's, and its player of the game's, when there is one. */
export function quickHighlight(r: GameResult, star: string | null): HighlightTag | null {
  const last = star?.split(' ').at(-1)
  let best: HighlightTag | null = null
  let most = -Infinity
  for (const p of r.plays) {
    const tag = p.highlight
    if (!tag || tag.icon === 'injury' || tag.icon === 'catastrophe') continue
    const words = tag.text.split(/[^\p{L}'-]+/u)
    const size = (ICON_SIZE[tag.icon] ?? 1) + (tag.titleStatus === 'Green' ? 4 : 0) + (last && words.includes(last) ? 4 : 0) + Math.min(2, Math.abs(p.yards) / 40)
    if (size > most) [best, most] = [tag, size]
  }
  return best
}

// ---- Playing several weeks ----

/** How many weeks "Play Next X Weeks" plays from here; 0 when there aren't at least two left. */
export function weeksToPlay(s: GameState): number {
  const { phase, gameWeek } = s.clock
  if (phase !== 'RegularSeason' || gameWeek === null || !s.yearPlan) return 0
  const games = regularSeasonGames(s)
  const P = PLAY_WEEKS
  const want = Math.max(2, Math.round(games * (games < P.shortSeasonGames ? P.shortSeasonShare : P.share)))
  const left = weeksIn(s.yearPlan, 'RegularSeason').length - gameWeek + 1
  return left < 2 ? 0 : Math.min(want, left)
}
