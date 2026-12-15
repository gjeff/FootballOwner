import type { StatLine } from '@/engine/sim/types'
import { teamFullName } from '@/engine/league/teamNames'
import type { Franchise, GameState } from '@/types/game'
import type { TeamSeasonTotals } from '@/types/season'
import { pastPreseason } from './standingsView'

// League Leaders (Jeff, Dec 15): every player's and every team's season stats for a year, for
// the Leaders screen to sort. The current season comes from the live season (team totals summed
// from its box scores, so the postseason has them too); earlier seasons from the permanent record:
// player lines regular and postseason, team totals regular season only (Simulation Engine §12).

export type SeasonPart = 'regular' | 'post'

export interface PlayerLeaderRow {
  id: string
  name: string
  position: string
  teamId: string
  team: string
  /** Still in the game (has a Player Card); a retired player is listed but can't be opened. */
  active: boolean
  line: StatLine
}

export interface TeamLeaderRow {
  id: string
  name: string
  abbreviation: string
  games: number
  totals: TeamSeasonTotals & { firstDowns?: number; sacksTaken?: number }
}

const franchisesOf = (s: GameState): Franchise[] => [...s.franchises, ...s.foldedFranchises]
const liveSeason = (s: GameState, year: number) => (s.season?.year === year ? s.season : null)

/** Seasons with stats to show, newest first. */
export function leaderYears(s: GameState): number[] {
  const years = new Set<number>()
  if (pastPreseason(s) && s.season?.year === s.clock.leagueYear) years.add(s.clock.leagueYear)
  for (const rows of Object.values(s.stats.players)) for (const r of rows) years.add(r.year)
  return [...years].sort((a, b) => b - a)
}

/** Whether a year has postseason stats yet. */
export function hasPostseason(s: GameState, year: number): boolean {
  const live = liveSeason(s, year)
  if (live) return live.games.some((g) => (g.phase === 'Playoffs' || g.phase === 'Championship') && live.box[g.id])
  return Object.values(s.stats.players).some((rows) => rows.some((r) => r.year === year && Object.keys(r.post).length))
}

export function playerLeaderRows(s: GameState, year: number, part: SeasonPart): PlayerLeaderRow[] {
  const teams = new Map(franchisesOf(s).map((f) => [f.id, f]))
  const people = new Map<string, { name: string; position: string; active: boolean }>()
  for (const p of s.players) people.set(p.id, { name: `${p.firstName} ${p.lastName}`, position: p.position, active: true })
  for (const r of s.retired) if (r.kind === 'player' && !people.has(r.id)) people.set(r.id, { name: `${r.firstName} ${r.lastName}`, position: r.position ?? '', active: false })

  const lines: { id: string; teamId: string; line: StatLine }[] = []
  const live = liveSeason(s, year)
  if (live) for (const [id, l] of Object.entries(live.players)) lines.push({ id, teamId: l.teamId, line: l[part] })
  else for (const [id, rows] of Object.entries(s.stats.players)) {
    const r = rows.find((x) => x.year === year)
    if (r) lines.push({ id, teamId: r.teamId, line: r[part] })
  }
  return lines
    .filter((x) => Object.keys(x.line).length && people.has(x.id))
    .map(({ id, teamId, line }) => {
      const who = people.get(id)!
      return { id, name: who.name, position: who.position, teamId, team: teams.get(teamId)?.abbreviation ?? '', active: who.active, line }
    })
}

const empty = (): TeamSeasonTotals & { firstDowns: number; sacksTaken: number } => ({
  games: 0, wins: 0, losses: 0, ties: 0, pointsFor: 0, pointsAgainst: 0, rushAtt: 0, rushYds: 0, passAtt: 0, passYds: 0,
  rushYdsAllowed: 0, passYdsAllowed: 0, giveaways: 0, takeaways: 0, penalties: 0, penaltyYds: 0, firstDowns: 0, sacksTaken: 0,
})

/** Team totals; null for an earlier season's postseason, which isn't kept. */
export function teamLeaderRows(s: GameState, year: number, part: SeasonPart): TeamLeaderRow[] | null {
  const live = liveSeason(s, year)
  const out = new Map<string, ReturnType<typeof empty>>()
  if (live) {
    const want = (phase: string) => (part === 'regular' ? phase === 'RegularSeason' : phase === 'Playoffs' || phase === 'Championship')
    for (const g of live.games) {
      const box = live.box[g.id]
      if (!box || !want(g.phase)) continue
      for (const [i, id] of [g.homeId, g.awayId].entries()) {
        const t = out.get(id) ?? empty()
        const mine = box.teams[i]!
        t.games++
        t.pointsFor += box.score[i]!
        t.pointsAgainst += box.score[1 - i]!
        t.rushAtt += mine.rushAtt
        t.rushYds += mine.rushYds
        t.passAtt += mine.passAtt
        t.passYds += mine.passYds
        t.rushYdsAllowed += mine.rushYdsAllowed
        t.passYdsAllowed += mine.passYdsAllowed
        t.giveaways += mine.giveaways
        t.takeaways += mine.takeaways
        t.penalties += mine.penalties
        t.penaltyYds += mine.penaltyYds
        t.firstDowns += mine.firstDowns
        t.sacksTaken += mine.sacksTaken
        out.set(id, t)
      }
    }
  } else {
    if (part === 'post') return null
    for (const f of franchisesOf(s)) {
      const r = f.seasons.find((x) => x.year === year)
      if (r?.totals) out.set(f.id, { ...empty(), ...r.totals })
    }
  }
  const teams = new Map(franchisesOf(s).map((f) => [f.id, f]))
  return [...out.entries()]
    .filter(([id, t]) => t.games > 0 && teams.has(id))
    .map(([id, totals]) => ({ id, name: teamFullName(teams.get(id)!), abbreviation: teams.get(id)!.abbreviation, games: totals.games, totals }))
}
