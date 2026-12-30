import { AWARD_ORDER } from '@/data/awards'
import { LEGACY } from '@/data/legacy'
import type { AwardId } from '@/types/awards'
import type { GameState } from '@/types/game'
import type { Position } from '@/types/people'
import type { StatLine } from '../sim/types'
import { isOnePlatoon } from '../league/positions'
import { positionScore, specialRates, specialValue, typicalSeason } from '../season/awards'

// How great each career was (Jeff, Dec 30), from what the save keeps for good: every season's stat
// lines, the awards and the champions. A season is judged the way the awards judge it, against a
// typical starter at his position that year, so eras and positions can be compared. Honors and
// titles add to it. Per team or over a whole career, so the Hall of Fame can use it too.

export interface CareerHonors {
  mvp: number
  /** Player of the Year awards of any kind. */
  poy: number
  first: number
  second: number
  titles: number
}

export interface Legacy {
  id: string
  name: string
  position: Position
  active: boolean
  /** Seasons counted, first and last. */
  from: number
  to: number
  seasons: number
  games: number
  score: number
  honors: CareerHonors
}

const gp = (l: StatLine) => l.gp ?? 0

interface YearLine { id: string; teamId: string; regular: StatLine; post: StatLine; position: Position }

/** Everyone's completed seasons by year, with the position he is remembered at. */
function byYear(s: GameState): Map<number, YearLine[]> {
  const position = new Map<string, Position>([...s.retired, ...s.players].flatMap((p) => ('position' in p && p.position ? [[p.id, p.position]] : [])))
  const out = new Map<number, YearLine[]>()
  for (const [id, rows] of Object.entries(s.stats.players)) {
    const pos = position.get(id)
    if (!pos) continue
    for (const r of rows) {
      const list = out.get(r.year) ?? []
      list.push({ id, teamId: r.teamId, regular: r.regular, post: r.post, position: pos })
      out.set(r.year, list)
    }
  }
  return out
}

/** Career scores, best first: with one team when `teamId` is given (only what he did there counts). */
export function legacies(s: GameState, teamId?: string): Legacy[] {
  const L = LEGACY
  const people = new Map<string, { name: string; active: boolean }>([
    ...s.retired.filter((r) => r.kind === 'player').map((r) => [r.id, { name: `${r.firstName} ${r.lastName}`, active: false }] as [string, { name: string; active: boolean }]),
    ...s.players.map((p) => [p.id, { name: `${p.firstName} ${p.lastName}`, active: true }] as [string, { name: string; active: boolean }]),
  ])
  const teams = [...s.franchises, ...s.foldedFranchises]
  const gamesOf = (id: string, year: number) => {
    const r = teams.find((f) => f.id === id)?.seasons.find((x) => x.year === year)
    return r ? r.wins + r.losses + r.ties : 0
  }
  const champion = new Map(s.champions.map((c) => [c.leagueYear, c.franchiseId]))
  const awards = new Map((s.awards ?? []).map((a) => [a.year, a]))
  const out = new Map<string, Legacy>()

  for (const [year, lines] of byYear(s)) {
    const twoWay = awards.get(year) ? !!awards.get(year)!.twoWay : isOnePlatoon(s)
    const clubs = new Set(lines.map((l) => l.teamId)).size
    const typical = typicalSeason(lines.map((l) => ({ position: l.position, line: l.regular })), clubs, twoWay)
    const rates = specialRates(lines.map((l) => l.regular))
    const season = Math.max(1, ...lines.map((l) => gp(l.regular)))
    for (const l of lines) {
      if (teamId && l.teamId !== teamId) continue
      const who = people.get(l.id)
      if (!who || !(gp(l.regular) || gp(l.post))) continue
      let points: number
      if (l.position === 'K' || l.position === 'P') {
        const v = specialValue(l.regular, rates)[l.position]
        points = Math.min(L.kicking.most, Math.max(0, L.kicking.season * (gp(l.regular) / season) + v * L.kicking.perPoint))
      } else {
        const usual = typical.get(l.position) ?? 1
        const index = Math.min(L.best, positionScore(l.position, l.regular, twoWay) / usual)
        // The postseason against the same yardstick, for as many games as he played.
        const played = gp(l.post) / season
        const post = played ? Math.max(0, positionScore(l.position, l.post, twoWay) / usual - L.replacement * played) : 0
        points = L.perSeason * (Math.max(0, index - L.replacement) + L.postseason * Math.min(post, L.best * played)) * (twoWay ? 1 : (L.position[l.position] ?? 1))
      }
      const c = out.get(l.id) ?? { id: l.id, name: who.name, position: l.position, active: who.active, from: year, to: year, seasons: 0, games: 0, score: 0, honors: { mvp: 0, poy: 0, first: 0, second: 0, titles: 0 } }
      c.from = Math.min(c.from, year)
      c.to = Math.max(c.to, year)
      c.seasons++
      c.games += gp(l.regular)
      if (champion.get(year) === l.teamId && gp(l.regular) >= gamesOf(l.teamId, year) / 2) {
        c.honors.titles++
        points += L.title
      }
      c.score += points
      out.set(l.id, c)
    }
  }

  const POY: AwardId[] = ['poy', 'opoy', 'dpoy']
  // This year's awards wait for this year's statistics.
  const closed = new Set(s.stats.league.map((x) => x.year))
  for (const a of (s.awards ?? []).filter((x) => closed.has(x.year))) {
    const here = (w: { id: string; teamId: string } | undefined) => (w && (!teamId || w.teamId === teamId) ? out.get(w.id) : undefined)
    for (const k of AWARD_ORDER) {
      const c = here(a.winners[k])
      if (!c) continue
      c.score += L.honors[k] ?? 0
      if (k === 'mvp') c.honors.mvp++
      if (POY.includes(k)) c.honors.poy++
    }
    // Named twice on one team (a returner who also catches passes) is one honor.
    const first = new Set(a.first.flatMap((p) => here(p) ?? []))
    const second = new Set(a.second.flatMap((p) => here(p) ?? []))
    for (const c of first) { c.score += L.first; c.honors.first++ }
    for (const c of second) if (!first.has(c)) { c.score += L.second; c.honors.second++ }
  }
  return [...out.values()].sort((a, b) => b.score - a.score || b.games - a.games)
}
