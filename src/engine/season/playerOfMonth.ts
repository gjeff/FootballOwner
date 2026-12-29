import { AWARD_FAME, MONTH_MIN_WEEKS, MONTH_QB } from '@/data/awards'
import type { GameState } from '@/types/game'
import { monthOf } from '../calendar/dates'
import { weeksIn } from '../calendar/plan'
import { fireEvent } from '../events/engine'
import { isOnePlatoon, positionLabel } from '../league/positions'
import { teamFullName, teamNickname } from '../league/teamNames'
import type { StatLine } from '../sim/types'
import { addLines } from './gameWeek'
import { overallScore, overallText } from './playersOfGame'

// Player of the Month (Jeff, Dec 29): every team's best over the month's regular-season games, and
// the league's. Every one of them gets a little better known; the owner reads about his own
// team's man and the league's. Nothing is stored: the month is read from the season's box scores.

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** The regular season's weeks by month; a month with too few joins the one beside it. */
export function seasonMonths(s: GameState): { month: number; weeks: number[] }[] {
  const out: { month: number; weeks: number[] }[] = []
  weeksIn(s.yearPlan!, 'RegularSeason').forEach((w, i) => {
    const month = monthOf(w.date)
    if (out.at(-1)?.month === month) out.at(-1)!.weeks.push(i + 1)
    else out.push({ month, weeks: [i + 1] })
  })
  for (let i = 0; i < out.length && out.length > 1; ) {
    if (out[i]!.weeks.length >= MONTH_MIN_WEEKS) { i++; continue }
    const into = i > 0 ? out[i - 1]! : out[i + 1]!
    into.weeks = [...into.weeks, ...out[i]!.weeks].sort((a, b) => a - b)
    out.splice(i, 1)
    i = 0
  }
  return out
}

/** "Back" is a word, "QB" isn't. */
const inProse = (label: string) => (label === label.toUpperCase() ? label : label.toLowerCase())

export const fameGain = (fame: number, amount: number) => Math.round((fame + amount * Math.max(0, 1 - fame / AWARD_FAME.ceiling)) * 10) / 10

/** After a Game Week: name the month's players if it was the month's last. */
export function namePlayersOfMonth(s: GameState): GameState {
  const { phase, gameWeek } = s.clock
  const season = s.season
  if (phase !== 'RegularSeason' || gameWeek === null || !season || !s.yearPlan) return s
  const month = seasonMonths(s).find((m) => m.weeks.at(-1) === gameWeek)
  if (!month) return s

  const lines = new Map<string, StatLine>()
  for (const g of season.games) {
    const box = season.box[g.id]
    if (g.phase !== 'RegularSeason' || !box || !month.weeks.includes(g.week)) continue
    for (const [id, l] of Object.entries(box.players)) lines.set(id, addLines(lines.get(id) ?? {}, l))
  }
  const twoWay = isOnePlatoon(s)
  const best = new Map<string, { id: string; score: number }>()
  let league: { id: string; score: number } | null = null
  for (const p of s.players) {
    const l = p.teamId && lines.get(p.id)
    if (!l) continue
    const score = overallScore(l) * (!twoWay && p.position === 'QB' ? MONTH_QB : 1)
    if (score > (best.get(p.teamId!)?.score ?? 0)) best.set(p.teamId!, { id: p.id, score })
    if (score > (league?.score ?? 0)) league = { id: p.id, score }
  }
  if (!league) return s

  const named = new Set([...best.values()].map((b) => b.id))
  const next: GameState = {
    ...s,
    players: s.players.map((p) => (p.id === league.id ? { ...p, fame: fameGain(p.fame, AWARD_FAME.leagueMonth) } : named.has(p.id) ? { ...p, fame: fameGain(p.fame, AWARD_FAME.teamMonth) } : p)),
  }
  const story = (id: string) => {
    const p = s.players.find((x) => x.id === id)!
    const f = s.franchises.find((x) => x.id === p.teamId)!
    return {
      teamId: f.id, personName: `${p.firstName} ${p.lastName}`, lastName: p.lastName, position: inProse(positionLabel(s, p.position)), date: s.clock.date, teamName: teamFullName(f), nickname: teamNickname(f),
      month: MONTHS[month.month - 1]!, did: overallText(lines.get(id)!), leagueName: s.league.name,
    }
  }
  const told = fireEvent(next, 'PLAYER_OF_MONTH_LEAGUE', story(league.id))
  const mine = best.get(s.userFranchiseId)
  return mine && mine.id !== league.id ? fireEvent(told, 'PLAYER_OF_MONTH_TEAM', story(mine.id)) : told
}
