import type { GameState } from '@/types/game'
import type { Player, PlayerLook } from '@/types/people'
import type { Evaluator } from '@/types/scouting'
import type { ScheduledGame, SeasonState } from '@/types/season'
import type { StatKey, StatLine } from '@/engine/sim/types'
import { evaluatorsOf, organizationalValue, reportedSkills, viewFor } from '../scouting/perception'
import { EVALUATOR_LABELS, reportText } from '../scouting/rosterView'
import { positionLabel, positionPairLabel } from '../league/positions'
import { teamFullName } from '../league/teamNames'
import { latestStatsYear, regularPlayed, seasonLine } from './seasons'

export { latestStatsYear, seasonLine }

// The Player Card (Jeff, Dec 12): one player from any screen. Factual stats (Simulation Engine
// §12, §15) are the same for everyone; the reports are the owner's staff's perceptions (Player
// Attributes §8). Pure reads over GameState: opening a card never changes the game.

// ---- Stat columns ----

export interface StatColumn {
  key: string
  label: string
  value: (l: StatLine) => number
  /** Decimal places shown (rates). */
  decimals?: number
  /** Lower is better (sorts ascending first). */
  lowBetter?: boolean
}
export interface StatGroup {
  id: string
  label: string
  columns: StatColumn[]
  /** Any of these keys nonzero means the player has numbers in this group. */
  keys: StatKey[]
}

const n = (l: StatLine, k: StatKey) => l[k] ?? 0
const raw = (key: StatKey, label: string, lowBetter = false): StatColumn => ({ key, label, value: (l) => n(l, key), ...(lowBetter ? { lowBetter } : {}) })
const rate = (key: string, label: string, top: StatKey | ((l: StatLine) => number), bottom: StatKey, scale = 1): StatColumn => ({
  key,
  label,
  decimals: 1,
  value: (l) => {
    const d = n(l, bottom)
    const t = typeof top === 'function' ? top(l) : n(l, top)
    return d ? (t / d) * scale : 0
  },
})

export const STAT_GROUPS: StatGroup[] = [
  {
    id: 'passing', label: 'Passing', keys: ['passAtt'],
    columns: [raw('passComp', 'Cmp'), raw('passAtt', 'Att'), rate('passPct', 'Pct', 'passComp', 'passAtt', 100), raw('passYds', 'Yds'), rate('passYpa', 'Y/A', 'passYds', 'passAtt'), raw('passTd', 'TD'), raw('passInt', 'Int', true), raw('sacksTaken', 'Sck', true)],
  },
  {
    id: 'rushing', label: 'Rushing', keys: ['rushAtt'],
    columns: [raw('rushAtt', 'Att'), raw('rushYds', 'Yds'), rate('rushAvg', 'Avg', 'rushYds', 'rushAtt'), raw('rushTd', 'TD'), raw('rushLong', 'Lng')],
  },
  {
    id: 'receiving', label: 'Receiving', keys: ['rec', 'targets'],
    columns: [raw('rec', 'Rec'), raw('targets', 'Tgt'), raw('recYds', 'Yds'), rate('recAvg', 'Avg', 'recYds', 'rec'), raw('recTd', 'TD'), raw('recLong', 'Lng')],
  },
  {
    id: 'defense', label: 'Defense', keys: ['tackles', 'sacks', 'int', 'passesDefended', 'forcedFumbles'],
    columns: [raw('tackles', 'Tkl'), raw('tfl', 'TFL'), raw('sacks', 'Sck'), raw('int', 'Int'), raw('passesDefended', 'PD'), raw('forcedFumbles', 'FF'), raw('fumbleRec', 'FR')],
  },
  {
    id: 'kicking', label: 'Kicking', keys: ['fga', 'convKickAtt'],
    columns: [raw('fgm', 'FGM'), raw('fga', 'FGA'), rate('fgPct', 'Pct', 'fgm', 'fga', 100), raw('fgLong', 'Lng'), raw('convKickMade', 'XPM'), raw('convKickAtt', 'XPA')],
  },
  {
    id: 'punting', label: 'Punting', keys: ['punts'],
    columns: [raw('punts', 'Punts'), rate('puntAvg', 'Avg', 'puntGross', 'punts'), rate('puntNetAvg', 'Net', 'puntNet', 'punts'), raw('puntsInside20', 'In20')],
  },
  {
    id: 'returns', label: 'Returns', keys: ['kr', 'pr'],
    columns: [raw('kr', 'KR'), raw('krYds', 'KR Yds'), raw('krTd', 'KR TD'), raw('pr', 'PR'), raw('prYds', 'PR Yds'), raw('prTd', 'PR TD')],
  },
  {
    id: 'blocking', label: 'Blocking', keys: ['blockOpps'],
    columns: [raw('snapsOff', 'Snaps'), raw('sacksAllowed', 'Sck Alw', true)],
  },
]

const GAMES: StatColumn[] = [raw('gp', 'GP'), raw('gs', 'GS')]
/** Times he was his team's player of the game (Jeff, Dec 28); only shown for those who have been. */
const PLAYER_OF_GAME = raw('pog', 'POG')

/** Which group his position leads with, so a quarterback's passing comes before his rushing. */
const LEAD: Record<Player['position'], string[]> = {
  QB: ['passing', 'rushing'], RB: ['rushing', 'receiving'], WR: ['receiving', 'rushing'], TE: ['receiving', 'blocking'],
  OL: ['blocking'], DL: ['defense'], EDGE: ['defense'], LB: ['defense'], DB: ['defense', 'returns'], K: ['kicking'], P: ['punting'],
}

/** The groups this player has numbers in across these lines, his position's first; his lead group even when empty. */
export function statGroupsFor(p: Pick<Player, 'position' | 'secondaryPosition'>, lines: StatLine[]): StatGroup[] {
  const has = (g: StatGroup) => lines.some((l) => g.keys.some((k) => n(l, k)))
  const lead = [...LEAD[p.position], ...(p.secondaryPosition ? LEAD[p.secondaryPosition] : [])]
  const order = [...new Set([...lead, ...STAT_GROUPS.map((g) => g.id)])]
  const groups = order.map((id) => STAT_GROUPS.find((g) => g.id === id)!).filter((g) => has(g))
  if (!groups.length) groups.push(STAT_GROUPS.find((g) => g.id === LEAD[p.position][0])!)
  return groups
}

/** The columns for those groups, games (and player of the game, if ever) first. Keys are unique across groups. */
export function statColumnsFor(groups: StatGroup[], lines: StatLine[] = []): StatColumn[] {
  return [...GAMES, ...(lines.some((l) => l.pog) ? [PLAYER_OF_GAME] : []), ...groups.flatMap((g) => g.columns.map((c) => ({ ...c, key: `${g.id}.${c.key}` })))]
}

/** Several lines as one: totals, with the "Long" stats kept as the best. */
export function sumLines(lines: StatLine[]): StatLine {
  const out: StatLine = {}
  for (const l of lines)
    for (const [k, v] of Object.entries(l) as [StatKey, number][]) out[k] = k.endsWith('Long') ? Math.max(out[k] ?? 0, v) : (out[k] ?? 0) + v
  return out
}

export function formatStat(c: StatColumn, l: StatLine): string {
  const v = c.value(l)
  return c.decimals ? v.toFixed(c.decimals) : String(Math.round(v * 10) / 10)
}

// ---- Header ----

export interface CardHeader {
  name: string
  positionLabel: string
  team: string
  teamId: string | null
  age: number
  height: string
  weight: number
  /** Professional seasons completed; 0 = rookie. */
  experience: number
}

export function cardHeader(s: GameState, p: Player): CardHeader {
  const f = p.teamId ? s.franchises.find((x) => x.id === p.teamId) : undefined
  return {
    name: `${p.firstName} ${p.lastName}`,
    positionLabel: positionPairLabel(s, p.position, p.secondaryPosition),
    team: f ? teamFullName(f) : 'Free Agent',
    teamId: f?.id ?? null,
    age: s.clock.leagueYear - p.birthYear,
    height: `${Math.floor(p.heightInches / 12)}'${p.heightInches % 12}"`,
    weight: p.weightPounds,
    experience: p.seasons,
  }
}

// ---- After football ----

export interface FormerPerson {
  id: string
  kind: 'player' | 'coach' | 'gm'
  name: string
  /** "Linebacker", "Coach". */
  what: string
  /** The last club he played or worked for, for his colors. */
  teamId: string | null
  /** "Retired after the 2028 season." */
  left: string
  birthYear: number
  /** His age when he left. */
  age: number
  seasons: number
  careerWins: number | null
  look?: PlayerLook
}

/**
 * Someone who has left the game (Jeff, Dec 30). Retired players leave the league's player list, so
 * a card opened from an old award, box score or leaders table is made from his retirement record;
 * his statistics and honors are all still there.
 */
export function formerPerson(s: GameState, id: string): FormerPerson | null {
  const r = s.retired.find((x) => x.id === id)
  if (!r) return null
  const y = r.retiredYear
  const left =
    r.reason === 'deceased' ? `Died of an injury suffered on the field in ${y}.`
    : r.reason === 'disability' ? `His career was ended by a permanent injury in ${y}.`
    : r.reason === 'injury' ? `Retired after the ${y} season because of an injury.`
    : r.reason === 'involuntary' ? `Out of football after the ${y} season, when no club had a place for him.`
    : `Retired after the ${y} season.`
  const award = (s.awards ?? []).flatMap((a) => [...Object.values(a.winners), ...a.first, ...a.second]).filter((w) => w?.id === id).at(-1)
  return {
    id, kind: r.kind, name: `${r.firstName} ${r.lastName}`,
    what: r.kind === 'player' ? (r.position ? positionLabel(s, r.position) : 'Player') : r.kind === 'gm' ? 'General Manager' : 'Coach',
    teamId: s.stats.players[id]?.at(-1)?.teamId ?? r.job?.teamId ?? award?.teamId ?? null,
    left, birthYear: r.birthYear, age: y - r.birthYear, seasons: r.seasons ?? 0, careerWins: r.careerWins ?? null,
    ...(r.look ? { look: r.look } : {}),
  }
}

// ---- Career ----

export interface CareerRow {
  key: string
  year: number
  label: string
  team: string
  line: StatLine
  /** The season still being played. */
  inProgress: boolean
}

const abbrOf = (s: GameState, teamId: string) =>
  s.franchises.find((f) => f.id === teamId)?.abbreviation ?? s.foldedFranchises.find((f) => f.id === teamId)?.abbreviation ?? '—'

/** Regular seasons, oldest first, including this season once it has started (his line so far). */
export function careerRows(s: GameState, playerId: string): CareerRow[] {
  const history = s.stats.players[playerId] ?? []
  const rows: CareerRow[] = history.map((r) => ({ key: `${r.year}-${r.teamId}`, year: r.year, label: String(r.year), team: abbrOf(s, r.teamId), line: r.regular, inProgress: false }))
  const season = s.season
  if (season && regularPlayed(season) && !history.some((r) => r.year === season.year)) {
    const line = season.players[playerId]
    if (line && Object.keys(line.regular).length)
      rows.push({ key: `${season.year}-${line.teamId}`, year: season.year, label: `${season.year}*`, team: abbrOf(s, line.teamId), line: line.regular, inProgress: true })
  }
  return rows
}

// ---- Game log ----

export interface GameLogRow {
  key: string
  date: string
  /** "Pre 2", "Wk 5", "Playoffs", "Final". */
  week: string
  /** "@ CLE", "vs CLE" (neutral site), "CLE". */
  opponent: string
  /** "W 24-17"; empty until played. */
  result: string
  played: boolean
  /** His line; null when the game was played without him (DNP) or isn't played yet. */
  line: StatLine | null
}

export interface GameLog {
  year: number
  rows: GameLogRow[]
}

const weekLabel = (g: ScheduledGame) =>
  g.phase === 'Preseason' ? `Pre ${g.week}` : g.phase === 'RegularSeason' ? `Wk ${g.week}` : g.phase === 'Playoffs' ? 'Playoffs' : 'Final'

/** The season with per-game detail to show: this one once any of its games is played, else last season's. */
function logSeason(s: GameState): SeasonState | null {
  if (s.season?.games.some((g) => g.played)) return s.season
  if (s.lastSeason?.games.some((g) => g.played)) return s.lastSeason
  return s.season ?? null
}

/**
 * His latest season game by game (Jeff, Dec 12): the games he played in, his team's games he
 * missed (DNP), and the rest of his team's schedule with just the opponent.
 */
export function gameLog(s: GameState, p: Player): GameLog | null {
  const season = logSeason(s)
  if (!season) return null
  const teamId = season === s.season ? (p.teamId ?? season.players[p.id]?.teamId) : (season.players[p.id]?.teamId ?? p.teamId)
  const rows: GameLogRow[] = []
  for (const g of season.games) {
    const box = season.box[g.id]
    const line = box?.players[p.id] ?? null
    // His games are his team's, plus any he played for another team earlier in the season.
    const side = line ? isOn(season, g, p.id, teamId) : teamId === g.homeId ? 0 : teamId === g.awayId ? 1 : null
    if (side === null) continue
    const home = side === 0
    const opp = home ? g.awayId : g.homeId
    const opponent = `${g.neutral ? 'vs ' : home ? '' : '@ '}${abbrOf(s, opp)}`
    let result = ''
    if (g.played && box) {
      const [us, them] = home ? box.score : [box.score[1], box.score[0]]
      result = `${us > them ? 'W' : us < them ? 'L' : 'T'} ${us}-${them}${box.overtime ? ' OT' : ''}`
    }
    rows.push({ key: g.id, date: g.date, week: weekLabel(g), opponent, result, played: g.played, line })
  }
  return { year: season.year, rows }
}

/** Which side he played on in a game he has a line in: his team's if it played, else the side whose team he was on. */
function isOn(season: SeasonState, g: ScheduledGame, playerId: string, teamId: string | null | undefined): 0 | 1 {
  if (teamId === g.homeId) return 0
  if (teamId === g.awayId) return 1
  // Traded or released since: the box doesn't say which side, so take the team his season line was with.
  return season.players[playerId]?.teamId === g.awayId ? 1 : 0
}

// ---- Reports ----

export interface CardReport {
  who: Evaluator
  label: string
  text: string
  value: number
  certainty: number
}

/**
 * The owner's staff's reports on him (Player Attributes §8), in the order Coach, GM, Scouts.
 * The owner's own players have all three; anyone else has what his staff has formed, at least
 * the scouts' first look.
 */
export function cardReports(s: GameState, p: Player): CardReport[] {
  const teamId = s.userFranchiseId
  const views = s.scouting.views[teamId] ?? {}
  const own = p.teamId === teamId
  const v = viewFor(s, views, teamId, p, own)
  const available = evaluatorsOf(s, teamId)
  const out: CardReport[] = []
  for (const who of ['coach', 'gm', 'scout'] as Evaluator[]) {
    const perc = v[who]
    if (!perc || !available.includes(who)) continue
    out.push({ who, label: EVALUATOR_LABELS[who], text: reportText(who, reportedSkills(s, teamId, who, p, perc), v, p.id, false, own) || 'Nothing stands out yet.', value: Math.round(organizationalValue(s, teamId, p, v, who)), certainty: perc.certainty })
  }
  return out
}
