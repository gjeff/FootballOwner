import { beforeAll, describe, expect, it } from 'vitest'
import { PLAYER_OF_GAME_FAME } from '@/data/playersOfGame'
import { getEra } from '@/data/eras'
import { buildOptions } from '../league/difficulty'
import type { GameState } from '@/types/game'
import { advance } from '../phases/advance'
import type { StatLine } from '../sim/types'
import { createStaffedGame, nextPhase, resolveDecisions, SUPPORTED } from '../testSupport'
import { defenseText, fameGained, offenseText, playersOfGame, quickHighlight, topOffense, weeksToPlay } from './playersOfGame'

const era = getEra(1933)
const atSeason = (): GameState => {
  let s = createStaffedGame({ startYear: 1933, cityId: era.cityIds[0]!, teamLocationName: 'Home', leagueName: 'L', teamCount: era.teams.default, options: buildOptions('normal', era) }, 3)
  while (s.clock.phase !== 'RegularSeason') s = resolveDecisions(nextPhase(s, SUPPORTED))
  return s
}

describe('team players of the game', () => {
  let before: GameState
  let after: GameState
  beforeAll(() => {
    before = atSeason()
    after = advance(before, { kind: 'playWeek' }).state
  })

  it('names one of its own for every team that played, and counts it on his season', () => {
    const season = after.season!
    for (const r of season.lastWeek!.results) {
      const box = season.box[r.gameId]!
      for (const [side, teamId] of [r.homeId, r.awayId].entries()) {
        const best = box.best![side]!
        const team = new Set(r.condition.filter((c) => c.teamId === teamId).map((c) => c.playerId))
        for (const id of [best.overall, best.offense, best.defense]) expect(team.has(id)).toBe(true)
        expect(box.players[best.overall]!.pog).toBe(1)
        expect(season.players[best.overall]!.regular.pog).toBe(1)
        const view = playersOfGame(after, r.gameId, teamId)!
        for (const p of [view.overall, view.offense, view.defense]) expect(p.text).not.toBe('')
        expect(view.overall.times).toBe(1)
      }
    }
  })

  it('makes them a little better known, and no one else', () => {
    const named = new Set(Object.values(after.season!.box).flatMap((b) => (b.best ?? []).flatMap((x) => (x ? [x.overall, x.offense, x.defense] : []))))
    const was = new Map(before.players.map((p) => [p.id, p.fame]))
    for (const p of after.players) {
      if (!was.has(p.id)) continue
      const gain = p.fame - was.get(p.id)!
      if (named.has(p.id)) expect(gain).toBeLessThanOrEqual(PLAYER_OF_GAME_FAME.overall + 0.05)
      else expect(gain).toBe(0)
    }
    const best = { overall: 'a', offense: 'a', defense: 'b' }
    expect(fameGained(best, false, () => 0).get('a')).toBe(PLAYER_OF_GAME_FAME.overall)
    expect(fameGained(best, true, () => 0).get('b')).toBe(PLAYER_OF_GAME_FAME.unit * PLAYER_OF_GAME_FAME.losingShare)
    expect(fameGained(best, false, () => 95).get('a')).toBe(0)
  })

  it('an older save, without them, shows none', () => {
    const r = after.season!.lastWeek!.results[0]!
    const { best: _, ...box } = after.season!.box[r.gameId]!
    const old = { ...after, season: { ...after.season!, box: { ...after.season!.box, [r.gameId]: box } } }
    expect(playersOfGame(old, r.gameId, r.homeId)).toBeNull()
  })

  it('has the top players on offense and a highlight to show', () => {
    const r = after.season!.lastWeek!.results[0]!
    const top = topOffense(after, r, r.homeId, 4)
    expect(top.length).toBeGreaterThan(0)
    expect(top.length).toBeLessThanOrEqual(4)
    const h = quickHighlight(r, null)
    if (h) expect(['injury', 'catastrophe']).not.toContain(h.icon)
  })

  it('says what they did in plain words', () => {
    const qb: StatLine = { passAtt: 27, passComp: 18, passYds: 243, passTd: 2, passInt: 1, rushAtt: 1, rushYds: 1 }
    expect(offenseText(qb)).toBe('18 of 27 for 243 yards, 2 TD, 1 INT')
    expect(offenseText({ rushAtt: 1, rushYds: 1, rec: 6, recYds: 88, recTd: 1 })).toBe('6 catches, 88 yards, 1 TD')
    expect(defenseText({ tackles: 7, sacks: 2, int: 1 })).toBe('1 interception, 2 sacks, 7 tackles')
  })

  it('plays a quarter of the season, half of a short one, and never past its end', () => {
    const withGames = (n: number): GameState => ({ ...before, rules: { ...before.rules, enacted: { ...before.rules.enacted, REGULAR_SEASON_GAMES: n } } })
    const weeks = before.yearPlan!.weeks.filter((w) => w.phase === 'RegularSeason').length
    expect(weeksToPlay(withGames(8))).toBe(4)
    expect(weeksToPlay(withGames(12))).toBe(3)
    expect(weeksToPlay(withGames(16))).toBe(4)
    expect(weeksToPlay({ ...withGames(16), clock: { ...before.clock, gameWeek: weeks - 1 } })).toBe(2)
    expect(weeksToPlay({ ...before, clock: { ...before.clock, gameWeek: weeks } })).toBe(0)
    expect(weeksToPlay({ ...before, clock: { ...before.clock, phase: 'Preseason' } })).toBe(0)
  })

  it('weeks played in a row keep what the weeks before reported', () => {
    const one = resolveDecisions(after)
    const next = advance(one, { kind: 'playWeek', continued: true }).state.review!
    const alone = advance(one, { kind: 'playWeek' }).state.review!
    const earlier = next.around.find((x) => x.label === 'Earlier weeks')!
    expect(earlier.items).toEqual(one.review!.headlines.map((h) => h.headline))
    expect(alone.around.some((x) => x.label === 'Earlier weeks')).toBe(false)
    for (const id of one.review!.desk) expect(next.desk).toContain(id)
    expect(next.headlines).toEqual(alone.headlines)
  })
})
